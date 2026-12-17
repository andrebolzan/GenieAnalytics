import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { createApi } from './qa/api.mjs'

export default {
  base:'/analytics/',
  envDir:false,
  server:{host:'127.0.0.1',fs:{deny:['**/qa/base.json*','**/.env*','**/*.{crt,pem}','**/.git/**']},
    headers:{'Content-Security-Policy':"frame-src 'none'; connect-src 'self' ws://127.0.0.1:*; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'"}},
  plugins:[react(),{
    name:'qa-local',
    apply:'serve',
    configureServer(server){
      const api = createApi(JSON.parse(readFileSync('qa/base.json','utf8')),server.config.mode!=='sem-mapa')
      server.middlewares.use((req,res,next)=>{
        if(!req.url.startsWith('/analytics/api/')) return next()
        const [status,data] = api(req.url,req.method)
        res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'})
        res.end(JSON.stringify(data))
      })
    }
  }]
}
