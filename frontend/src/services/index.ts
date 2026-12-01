import { desktop } from './desktop'
import { web } from './http'
export const isDesktop = import.meta.env.MODE === 'desktop'
export const services = isDesktop ? desktop : web
