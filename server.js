/**
 * RPG VTT MVP - Server
 * - Express + SQLite
 * - JWT Auth
 * - CRUD de Fichas (por usuário)
 * - Campanhas compartilhadas (salas)
 * - CRUD de Cenários (por campanha ou pessoal)
 * - Socket.IO para sincronização do cenário em tempo real
 */
require('dotenv').config();

const path = require('path');
const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const { initDb } = require('./src/db');
const { authRouter } = require('./src/routes/auth');
const { sheetsRouter } = require('./src/routes/sheets');
const { scenesRouter } = require('./src/routes/scenes');
const { campaignsRouter } = require('./src/routes/campaigns');
const { handoutsRouter } = require('./src/routes/handouts');
const { assetsRouter, getUploadDir } = require('./src/routes/assets');
const { chatRouter } = require('./src/routes/chat');
const { snapshotsRouter } = require('./src/routes/snapshots');
const { setupSockets } = require('./src/sockets');

const app = express();
const server = http.createServer(app);

const PORT = Number(process.env.PORT || 3001);

app.use(helmet({
  contentSecurityPolicy: false // MVP: facilita rodar local e carregar data URLs
}));
app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(morgan('dev'));

initDb();

app.use('/api/auth', authRouter);
app.use('/api/sheets', sheetsRouter);
app.use('/api/campaigns', campaignsRouter);
app.use('/api/scenes', scenesRouter);
app.use('/api/handouts', handoutsRouter);
app.use('/api/assets', assetsRouter);
app.use('/api/chat', chatRouter);
app.use('/api/snapshots', snapshotsRouter);

// uploads
app.use('/uploads', express.static(getUploadDir()));

// Static frontend
app.use('/', express.static(path.join(__dirname, 'public')));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

setupSockets(server);

server.listen(PORT, () => {
  console.log(`[VTT] Rodando em http://localhost:${PORT}`);
});
