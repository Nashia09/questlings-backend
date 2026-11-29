import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const IMAGES_DIR = fileURLToPath(new URL('../../public/images', import.meta.url));

export const images = express.Router();

// 1. If the file exists in public/images, express.static sends it and the request ends here.
images.use(express.static(IMAGES_DIR));

// 2. Otherwise express.static calls next(), so we explain that the image is missing.
images.use((req, res) => {
  res.locals.logNote = 'missing image';
  res.status(404).json({
    error: 'Image not found',
    image: path.basename(req.path),
  });
});
