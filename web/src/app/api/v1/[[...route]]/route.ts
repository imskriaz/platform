import type { NextRequest } from 'next/server';
import { routeApiRequest } from '@alumnicommons/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{ route?: string[] }>;
};

export async function GET(request: NextRequest, context: RouteContext): Promise<Response> {
  return dispatch(request, context);
}

export async function POST(request: NextRequest, context: RouteContext): Promise<Response> {
  return dispatch(request, context);
}

export async function PUT(request: NextRequest, context: RouteContext): Promise<Response> {
  return dispatch(request, context);
}

export async function PATCH(request: NextRequest, context: RouteContext): Promise<Response> {
  return dispatch(request, context);
}

export async function DELETE(request: NextRequest, context: RouteContext): Promise<Response> {
  return dispatch(request, context);
}

async function dispatch(request: NextRequest, context: RouteContext): Promise<Response> {
  return routeApiRequest(request, (await context.params).route ?? []);
}
