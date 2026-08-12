import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  const { username, password } = await req.json();

  const validUser = process.env.APP_USERNAME || 'admin';
  const validPass = process.env.APP_PASSWORD || 'G4c3AdH9m!';

  if (username === validUser && password === validPass) {
    const response = NextResponse.json({ ok: true });
    response.cookies.set('auth', 'true', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 8, // 8 horas
      path: '/',
    });
    return response;
  }

  return NextResponse.json({ ok: false, error: 'Credenciales incorrectas' }, { status: 401 });
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set('auth', '', { maxAge: 0, path: '/' });
  return response;
}

export async function GET() {
  // El middleware de autenticación ya valida el acceso. Si la petición llega aquí, las credenciales son válidas.
  return NextResponse.json({ authenticated: true });
}
