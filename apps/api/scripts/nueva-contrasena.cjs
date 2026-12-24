// Pone una contraseña nueva a una cuenta cuando se ha olvidado. La escribe la persona en su terminal:
//   node apps/api/scripts/nueva-contrasena.cjs correo@ejemplo.com
// Usa la base de datos de apps/api/.env y cierra todas las sesiones abiertas de esa cuenta.
const path = require('node:path');
const readline = require('node:readline');
const { Writable } = require('node:stream');
const { hash } = require('@node-rs/argon2');
const { PrismaClient } = require('@prisma/client');

try {
  process.loadEnvFile(path.join(__dirname, '../.env'));
} catch {
  /* variables ya definidas en el entorno */
}

// Los mismos parámetros y límites que AuthService y RegisterInput.
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 };
const MIN = 8;
const MAX = 128;

/** Lee una línea por pregunta sin mostrar lo que se escribe. */
function hiddenPrompt() {
  const silent = new Writable({ write: (_chunk, _enc, done) => done() });
  const rl = readline.createInterface({ input: process.stdin, output: silent, terminal: process.stdin.isTTY });
  const lines = rl[Symbol.asyncIterator]();
  rl.on('SIGINT', () => {
    console.log('\nCancelado. No se ha cambiado nada.');
    process.exit(1);
  });
  return {
    ask: async (question) => {
      process.stdout.write(question);
      const { value } = await lines.next();
      process.stdout.write('\n');
      return value ?? '';
    },
    close: () => rl.close(),
  };
}

async function main() {
  const email = (process.argv[2] ?? '').trim().toLowerCase();
  if (!email) throw new Error('Indica el correo de la cuenta.');
  const prisma = new PrismaClient({ log: [] });
  const prompt = hiddenPrompt();
  try {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
    if (!user) throw new Error('No hay ninguna cuenta con ese correo.');
    console.log(`Cuenta: ${user.username}. Lo que escribas no se verá en pantalla.`);
    const password = await prompt.ask(`Contraseña nueva (mínimo ${MIN} caracteres): `);
    if (password.length < MIN || password.length > MAX) throw new Error(`La contraseña debe tener entre ${MIN} y ${MAX} caracteres.`);
    if ((await prompt.ask('Escríbela otra vez: ')) !== password) throw new Error('Las dos contraseñas no coinciden.');
    const passwordHash = await hash(password, ARGON);
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
      prisma.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    console.log('Listo. Ya puedes entrar con la contraseña nueva.');
  } finally {
    prompt.close();
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(`${e.message}\nNo se ha cambiado nada.`);
  process.exitCode = 1;
});
