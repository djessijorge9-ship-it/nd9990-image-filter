import express from 'express';
import { deleteLocalFiles, filterImageFromURL, ImageError } from './util/util.js';

export const app = express();
app.disable('x-powered-by');
app.set('query parser', 'simple');

app.get('/', (_req, res) => {
  res.type('text').send('Try GET /filteredimage?image_url=<public image URL>');
});

app.get('/filteredimage', async (req, res) => {
  const url = req.query.image_url;
  if (typeof url !== 'string' || !url.trim()) {
    return res.status(400).json({ error: 'Supply one image_url query parameter.' });
  }

  let file;
  try {
    file = await filterImageFromURL(url);
    if (res.destroyed) return;

    res.set('Cache-Control', 'no-store');
    await new Promise((resolve, reject) => {
      res.sendFile(file, { acceptRanges: false }, err => err ? reject(err) : resolve());
    });
  } catch (error) {
    if (res.destroyed) return;
    if (res.headersSent) return res.destroy();
    if (error instanceof ImageError) {
      return res.status(error.status).json({ error: error.message });
    }
    res.status(500).json({ error: 'The image could not be served.' });
  } finally {
    if (file) {
      await deleteLocalFiles([file]).catch(() => console.error('Temporary JPEG cleanup failed.'));
    }
  }
});
