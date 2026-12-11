import {fileURLToPath} from 'node:url'
/** @type {import('next').NextConfig} */
const config = {
  poweredByHeader:false,
  reactStrictMode:true,
  outputFileTracingRoot:fileURLToPath(new URL('.',import.meta.url)),
  webpack(config, {dev}) {
    if (!dev) config.cache = false
    return config
  }
}
export default config
