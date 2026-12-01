"""Desktop workspace. Snapshots are immutable and account-owned content is isolated."""
import hashlib
import hmac
import json
import re
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path


def stamp():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


class Store:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, timeout=15)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
            pragma foreign_keys=on;
            pragma journal_mode=WAL;
            create table if not exists account(
                id integer primary key, email text unique not null, name text not null,
                salt blob not null, digest blob not null, admin integer not null,
                enabled integer not null default 1);
            create table if not exists snapshot(
                id integer primary key, owner integer references account, topic text not null,
                title text not null, hash text not null, payload text not null, created text not null);
            create unique index if not exists snap_key on snapshot(ifnull(owner,0),topic,hash);
            create table if not exists saved(
                id integer primary key, owner integer not null references account, kind text not null,
                title text not null, payload text not null, created text not null);
            create table if not exists event(
                id integer primary key, time text not null, kind text not null, detail text not null);
            create table if not exists setting(key text primary key, value text not null);
        """)

    def log(self, kind, detail):
        with self.db:
            self.db.execute("insert into event(time,kind,detail) values(?,?,?)", (stamp(), kind, detail))

    def setting(self, key, default):
        row = self.db.execute("select value from setting where key=?", (key,)).fetchone()
        return row[0] if row else default

    def configure(self, key, value):
        with self.db:
            self.db.execute("insert or replace into setting values(?,?)", (key, value))

    def user(self, uid):
        return self.db.execute("select id,email,name,admin from account where id=? and enabled=1", (uid,)).fetchone()

    def require(self, uid, admin=False):
        user = self.user(uid)
        if not user or (admin and not user["admin"]):
            raise ValueError("请先使用有权限的账号登录 / Sign in with an authorized account.")
        return user

    @staticmethod
    def password(password, salt):
        return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 600_000)

    def register(self, email, password):
        email = email.strip().casefold()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(email)>254 or not 8 <= len(password) <= 512:
            raise ValueError("请填写有效邮箱，密码为 8–512 个字符。")
        salt = secrets.token_bytes(16)
        digest = self.password(password, salt)
        try:
            with self.db:
                self.db.execute("begin immediate")
                return self.db.execute("insert into account(email,name,salt,digest,admin) values(?,?,?,?,not exists(select 1 from account))",
                                       (email,email.split("@")[0],salt,digest)).lastrowid
        except sqlite3.IntegrityError as exc:
            raise ValueError("邮箱已注册 / Email already registered.") from exc

    def login(self, email, password):
        row = self.db.execute("select * from account where email=? and enabled=1", (email.strip().casefold(),)).fetchone()
        if not row or not hmac.compare_digest(self.password(password,row["salt"]),row["digest"]):
            raise ValueError("邮箱或密码错误，或账号已停用。")
        return row["id"]

    def change_password(self, uid, old, new):
        user = self.require(uid)
        if not 8 <= len(new) <= 512 or new == old:
            raise ValueError("新密码须为 8–512 个字符，且与旧密码不同。")
        with self.db:
            self.db.execute("begin immediate")
            self.login(user["email"],old)
            salt = secrets.token_bytes(16)
            self.db.execute("update account set salt=?,digest=? where id=?", (salt,self.password(new,salt),uid))

    def manage(self, uid, target, field):
        self.require(uid, True)
        if target == uid or field not in ("admin","enabled"):
            raise ValueError("请选择其他账号。")
        with self.db:
            self.db.execute(f"update account set {field}=1-{field} where id=?", (target,))
        self.log("account", f"{field} changed for #{target}")

    def publish(self, owner, topic, title, data):
        if owner is not None:
            self.require(owner)
        payload = encode(data)
        digest = hashlib.sha256(payload.encode()).hexdigest()
        with self.db:
            cursor = self.db.execute("insert or ignore into snapshot(owner,topic,title,hash,payload,created) values(?,?,?,?,?,?)",
                                     (owner, topic, title, digest, payload, stamp()))
            row = self.db.execute("select id from snapshot where owner is ? and topic=? and hash=?", (owner,topic,digest)).fetchone()
        return row[0], bool(cursor.rowcount)

    def catalog(self, uid):
        if uid:
            self.require(uid)
        return self.db.execute("select id,title,owner,topic,created from snapshot where owner is null or owner=? order by id desc", (uid,)).fetchall()

    def snapshot(self, uid, ident):
        if uid:
            self.require(uid)
        row = self.db.execute("select * from snapshot where id=? and (owner is null or owner=?)", (ident,uid)).fetchone()
        if not row:
            raise ValueError("无法访问此版本。")
        return json.loads(row["payload"])

    def save(self, uid, kind, title, data):
        self.require(uid)
        if not title.strip():
            raise ValueError("请填写名称。")
        with self.db:
            return self.db.execute("insert into saved(owner,kind,title,payload,created) values(?,?,?,?,?)",
                                   (uid,kind,title,encode(data),stamp())).lastrowid

    def library(self, uid):
        self.require(uid)
        return self.db.execute("select * from saved where owner=? order by id desc",(uid,)).fetchall()
