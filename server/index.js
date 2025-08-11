import express from 'express';
import logger from "morgan";
import dotenv from 'dotenv';
import { createClient } from "@libsql/client"

import { Server } from "socket.io";
import { createServer } from "node:http";

dotenv.config();
const port = process.env.PORT;

const app = express();
const server = createServer(app);
const io = new Server(server);

const db = createClient({
    url: process.env.DB_URL,
    authToken: process.env.DB_TOKEN
});

await db.execute(`
    CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        content TEXT,
        user TEXT
    )    
`)

app.use(logger('dev'));

io.on("connection", async (socket) => {
    console.log('A user has connected');

    socket.on('chat message', async (msg) => {
        const username = socket.handshake.auth.username ?? "Anonymous";
        
        let result
        try {
            result = await db.execute({
                sql: `INSERT INTO messages (content, user) VALUES (:content, :username)`,
                args: {content: msg, username}
            });
        } catch (error) {
            console.error("Error saving message:", error);
            return;
        }

        console.log('Message received: ' + msg);
        io.emit("chat message", msg, result.lastInsertRowid.toString());
    });

    socket.on('disconnect', () => {
        console.log('A user has disconnected');
    });
 
    if (!socket.recovered) {
        try {
            const result = await db.execute({
                sql: `SELECT id, content FROM messages WHERE id > ?`,
                args: [socket.handshake.auth.serverOffset ?? 0],
            }); 

            result.rows.forEach(row => {
                socket.emit("chat message", row.content, row.id.toString(), socket.handshake.auth.username ?? "Anonymous");
            });
        } catch (error) {
            console.error("Error fetching messages:", error);
            return;
        }
    }
});

app.get('/', (req, res) => {
    res.sendFile(process.cwd() + "/client/index.html");
});

server.listen(port, () => {
    console.log(`Server is running on http://localhost:${port}`);
});
