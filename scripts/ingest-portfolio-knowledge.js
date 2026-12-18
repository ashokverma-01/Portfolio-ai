require('../server/src/config/loadEnv');

const fs = require('node:fs');
const path = require('node:path');
const OpenAI = require('openai');

const knowledgePath = path.resolve(__dirname, '../server/knowledge/portfolio.md');
const serverEnvPath = path.resolve(__dirname, '../server/.env');

function saveVectorStoreId(vectorStoreId) {
  const current = fs.existsSync(serverEnvPath) ? fs.readFileSync(serverEnvPath, 'utf8') : '';
  const entry = `OPENAI_VECTOR_STORE_ID=${vectorStoreId}`;
  const updated = /^\s*OPENAI_VECTOR_STORE_ID\s*=.*$/m.test(current)
    ? current.replace(/^\s*OPENAI_VECTOR_STORE_ID\s*=.*$/m, entry)
    : `${current.trimEnd()}${current.trim() ? '\n' : ''}${entry}\n`;
  fs.writeFileSync(serverEnvPath, updated, 'utf8');
}

async function main() {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is missing. Add it to server/.env, then run this command again.');
  }
  if (!fs.existsSync(knowledgePath)) throw new Error('Portfolio knowledge file was not found.');

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 60_000, maxRetries: 1 });
  let vectorStoreId = process.env.OPENAI_VECTOR_STORE_ID?.trim();
  const vectorStore = vectorStoreId
    ? await client.vectorStores.retrieve(vectorStoreId)
    : await client.vectorStores.create({ name: 'AV Software portfolio knowledge' });
  vectorStoreId = vectorStore.id;

  const existingFiles = await client.vectorStores.files.list(vectorStoreId, { limit: 100 });
  const indexedFile = await client.vectorStores.files.uploadAndPoll(
    vectorStoreId,
    fs.createReadStream(knowledgePath),
    { pollIntervalMs: 1_000 }
  );
  if (indexedFile.status !== 'completed') {
    throw new Error(indexedFile.last_error?.message || `Knowledge indexing ended with status: ${indexedFile.status}`);
  }

  for (const file of existingFiles.data) {
    await client.vectorStores.files.delete(file.id, { vector_store_id: vectorStoreId });
  }

  saveVectorStoreId(vectorStoreId);
  console.log(`Portfolio knowledge indexed successfully. Vector store ID saved to ${path.relative(process.cwd(), serverEnvPath)}.`);
}

main().catch((error) => {
  console.error(`Portfolio knowledge indexing failed: ${error.message}`);
  process.exitCode = 1;
});
