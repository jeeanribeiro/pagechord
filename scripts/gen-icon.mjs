import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';
const mark =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><linearGradient id="a" x2=".9" y2="1"><stop stop-color="#9d76ff"/><stop offset="1" stop-color="#5125cb"/></linearGradient></defs><rect width="128" height="128" rx="34" fill="url(#a)"/><path d="M29 85V40Q29 29 40 29H76" fill="none" stroke="#fff" stroke-opacity=".69" stroke-width="10" stroke-linecap="round"/><path d="M49 99V60Q49 49 60 49H88Q99 49 99 60V73Q99 84 88 84H69" fill="none" stroke="white" stroke-width="11" stroke-linejoin="round" stroke-linecap="round"/><circle cx="69" cy="84" r="7" fill="#fff"/></svg>';
await writeFile('public/icon/pagechord.svg', mark);
for (const s of [16, 32, 48, 128, 512])
  await sharp(Buffer.from(mark), { density: 500 })
    .resize(s, s)
    .png()
    .toFile(s === 512 ? 'docs/store/icon-512.png' : 'public/icon/' + s + '.png');
