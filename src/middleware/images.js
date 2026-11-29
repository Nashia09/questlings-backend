import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const IMAGES_DIR = fileURLToPath(new URL('../../public/images', import.meta.url));

export const images = express.Router();

images.use(express.static(IMAGES_DIR));

images.use((req, res) => {
  res.locals.logNote = 'missing image';
  res.status(404).json({
    error: 'Image not found',
    image: path.basename(req.path),
  });
});
