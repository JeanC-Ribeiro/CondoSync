import { isStrongPassword, PASSWORD_RULES } from '../../src/services/passwordService.js';

export function canPrompt() {
  return Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

export function promptHidden(question) {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    let value = '';
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    const finish = (error) => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          finish();
          return;
        }
        if (char === '\u0003' || char === '\u001b') {
          finish(new Error('Operação cancelada.'));
          return;
        }
        if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1);
        } else if (char >= ' ') {
          value += char;
        }
      }
    };
    stdin.on('data', onData);
  });
}

export async function promptNewPassword() {
  console.log(PASSWORD_RULES.description);
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const first = await promptHidden('Nova senha: ');
    if (!isStrongPassword(first)) {
      console.log('Senha fraca. Tente novamente.');
      continue;
    }
    const second = await promptHidden('Confirme a senha: ');
    if (first !== second) {
      console.log('As senhas não conferem. Tente novamente.');
      continue;
    }
    return first;
  }
  throw new Error('Não foi possível definir a senha após três tentativas.');
}
