// Minimal mock SMTP (plain, AUTH PLAIN/LOGIN, DATA) that appends every 6-digit code it sees to a file.
// Mirrors startMockSmtpServer() from e2eAcceptance.test.ts for use by the bash sandbox script.
import net from 'node:net';
import fs from 'node:fs';

const port = Number(process.argv[2] || 2525);
const outFile = process.argv[3];
const sockets = new Set();

function decodePart(raw) {
  let text = raw;
  const b64 = /Content-Transfer-Encoding:\s*base64\s*\r?\n\r?\n([\s\S]*?)(?:\r?\n--|$)/i.exec(raw);
  if (b64) {
    try { text += '\n' + Buffer.from(b64[1].replace(/\s+/g, ''), 'base64').toString('utf8'); } catch {}
  }
  const qp = /Content-Transfer-Encoding:\s*quoted-printable\s*\r?\n\r?\n([\s\S]*?)(?:\r?\n--|$)/i.exec(raw);
  if (qp) text += '\n' + qp[1].replace(/=3D/g, '=').replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  return text;
}

const server = net.createServer((socket) => {
  sockets.add(socket);
  socket.on('close', () => sockets.delete(socket));
  let buffer = '', inData = false, authStage = 'none', dataLines = [];
  socket.write('220 localhost ESMTP MockSMTP\r\n');
  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    while (true) {
      const nl = buffer.indexOf('\n');
      if (nl === -1) break;
      const line = buffer.slice(0, nl).replace(/\r$/, '');
      buffer = buffer.slice(nl + 1);
      if (inData) {
        if (line === '.') {
          inData = false;
          const text = decodePart(dataLines.join('\r\n'));
          const m = /Verification Code[^0-9]*(\d{6})/i.exec(text) || /code[^0-9]*(\d{6})/i.exec(text) || /\b(\d{6})\b/.exec(text);
          if (m) fs.appendFileSync(outFile, m[1] + '\n');
          dataLines = [];
          socket.write('250 2.0.0 OK queued\r\n');
        } else dataLines.push(line.startsWith('..') ? line.slice(1) : line);
        continue;
      }
      if (authStage === 'login_user') { authStage = 'login_pass'; socket.write('334 UGFzc3dvcmQ6\r\n'); continue; }
      if (authStage === 'login_pass') { authStage = 'none'; socket.write('235 2.7.0 Authentication successful\r\n'); continue; }
      const up = line.toUpperCase();
      if (up.startsWith('EHLO')) socket.write('250-localhost\r\n250 AUTH PLAIN LOGIN\r\n');
      else if (up.startsWith('HELO')) socket.write('250 localhost\r\n');
      else if (up.startsWith('AUTH PLAIN')) socket.write('235 2.7.0 Authentication successful\r\n');
      else if (up.startsWith('AUTH LOGIN')) { authStage = 'login_user'; socket.write('334 VXNlcm5hbWU6\r\n'); }
      else if (up.startsWith('MAIL FROM:') || up.startsWith('RCPT TO:') || up === 'RSET' || up === 'NOOP') socket.write('250 2.1.0 OK\r\n');
      else if (up === 'DATA') { inData = true; dataLines = []; socket.write('354 End data with <CR><LF>.<CR><LF>\r\n'); }
      else if (up === 'QUIT') { socket.write('221 2.0.0 Bye\r\n'); socket.end(); }
      else socket.write('500 5.5.1 Unrecognized command\r\n');
    }
  });
  socket.on('error', () => {});
});

server.listen(port, '127.0.0.1', () => console.log('mock-smtp listening on', port));
process.on('SIGTERM', () => { for (const s of sockets) s.destroy(); server.close(() => process.exit(0)); });
