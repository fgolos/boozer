import { getNeonAuth } from '@/lib/neon/auth-server'

type Params = { params: Promise<{ path: string[] }> }

export const GET = (request: Request, params: Params) => getNeonAuth().handler().GET(request, params)
export const POST = (request: Request, params: Params) => getNeonAuth().handler().POST(request, params)
export const PUT = (request: Request, params: Params) => getNeonAuth().handler().PUT(request, params)
export const PATCH = (request: Request, params: Params) => getNeonAuth().handler().PATCH(request, params)
export const DELETE = (request: Request, params: Params) => getNeonAuth().handler().DELETE(request, params)
