import net from "node:net";

/**
 * Local SMTP capture stub for E2E runs: it speaks just enough SMTP for
 * nodemailer and keeps every message in memory, so double opt-in mail never
 * leaves the test machine and no real mailbox is contacted.
 */
export function startSmtpSink() {
  const messages = [];

  const server = net.createServer((socket) => {
    socket.setEncoding("utf8");
    let buffer = "";
    let inData = false;
    let current = { from: "", to: [], data: "" };
    socket.write("220 luxe-e2e.local ESMTP sink\r\n");
    socket.on("error", () => {});

    socket.on("data", (chunk) => {
      buffer += chunk;
      for (;;) {
        if (inData) {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end === -1) return;
          current.data = buffer.slice(0, end);
          buffer = buffer.slice(end + 5);
          inData = false;
          messages.push({ ...current });
          current = { from: "", to: [], data: "" };
          socket.write("250 2.0.0 captured\r\n");
          continue;
        }
        const lineEnd = buffer.indexOf("\r\n");
        if (lineEnd === -1) return;
        const line = buffer.slice(0, lineEnd);
        buffer = buffer.slice(lineEnd + 2);
        const command = line.slice(0, 4).toUpperCase();
        if (command === "EHLO" || command === "HELO") {
          socket.write("250 luxe-e2e.local\r\n");
        } else if (command === "MAIL") {
          current.from = line;
          socket.write("250 2.1.0 OK\r\n");
        } else if (command === "RCPT") {
          current.to.push(line);
          socket.write("250 2.1.5 OK\r\n");
        } else if (command === "DATA") {
          inData = true;
          socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
        } else if (command === "QUIT") {
          socket.write("221 2.0.0 Bye\r\n");
          socket.end();
        } else {
          socket.write("250 OK\r\n");
        }
      }
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, port: server.address().port, messages });
    });
  });
}
