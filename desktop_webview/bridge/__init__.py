"""The only Python surface JavaScript may call.

pywebview exposes every public attribute of the object passed as js_api and walks
nested objects recursively. That means "what is exposed" is decided by Python's
namespace, not by a separate allow-list file - so the rule here is strict:
**every public name on this class is public API**, and everything else must start
with an underscore.

There is deliberately no generic dispatch (call(name, *args)): one method per
capability keeps the surface auditable and lets each one validate its own input.
"""
from .api import Api, BridgeError

__all__ = ["Api", "BridgeError"]
