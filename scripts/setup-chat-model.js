const path = require('node:path');
const { homedir } = require('node:os');
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');

const model = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';
const revision = '2c4055b12046f11709e9df2c122e59ffbdc2f900';
const folder = path.join(homedir(), '.av-portfolio', 'models', model);
const files = {
  'config.json': 'ce7fe159b2eee53ef2b9704a72a4efa6c22248b4',
  'tokenizer_config.json': '9f3bfd538ec86d360dc988dac25e3cfb0c4c14d5',
  'tokenizer.json': 'b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441',
  'onnx/model_quantized.onnx': '66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc'
};

async function setup() {
  await fs.mkdir(path.join(folder, 'onnx'), { recursive: true });
  for (const [name, hash] of Object.entries(files)) {
    const r = await fetch('https://huggingface.co/' + model + '/resolve/' + revision + '/' + name);
    if (!r.ok) throw new Error(name + ' download failed (' + r.status + ')');
    const data = Buffer.from(await r.arrayBuffer());
    const digest = hash.length === 64 ? createHash('sha256') : createHash('sha1').update('blob ' + data.length + '\0');
    if (digest.update(data).digest('hex') !== hash) throw new Error('Checksum mismatch for ' + name);
    await fs.writeFile(path.join(folder, name), data);
    console.log('Verified ' + name);
  }
}

setup().catch(error => { console.error(error.message); process.exitCode = 1; });
