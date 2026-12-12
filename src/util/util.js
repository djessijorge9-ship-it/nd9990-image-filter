import { randomUUID } from 'node:crypto';
import { lookup } from 'node:dns';
import { rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { imageSize } from 'image-size';
import ipaddr from 'ipaddr.js';
import { Jimp } from 'jimp';

const maxBytes = 12 * 1024 * 1024;
const maxPixels = 12_000_000;

export class ImageError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function isPublic(address) {
  return ipaddr.process(address).range() === 'unicast';
}

function invalidUrl() {
  return new ImageError(400, 'Use a public HTTP or HTTPS URL without credentials or custom ports.');
}

function parseUrl(input, base) {
  let url;
  try {
    url = new URL(input, base);
  } catch {
    throw invalidUrl();
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!['http:', 'https:'].includes(url.protocol) || url.port ||
      url.username || url.password || !host || /(^|\.)localhost$/.test(host) ||
      (isIP(host) ? !isPublic(host) : !host.includes('.'))) {
    throw invalidUrl();
  }
  return url;
}

// Filter the records actually used by the connection, avoiding a second lookup.
function publicLookup(host, options, done) {
  lookup(host, { ...options, all: true }, (error, records) => {
    if (error) return done(error);
    const addresses = records.filter(record => isPublic(record.address));
    if (!addresses.length) return done(invalidUrl());
    if (options.all) return done(null, addresses);
    done(null, addresses[0].address, addresses[0].family);
  });
}

async function download(input) {
  const signal = AbortSignal.timeout(20_000);
  let url = parseUrl(input);
  try {
    for (let redirects = 0; redirects <= 3; redirects++) {
      const transport = url.protocol === 'https:' ? https : http;
      const response = await new Promise((resolve, reject) => {
        transport.get(url, {
          signal,
          lookup: publicLookup,
          headers: {
            'User-Agent': 'UdagramImageFilter/1.0 (Udacity Cloud Developer; image resize project)',
            Accept: 'image/jpeg,image/png,image/bmp'
          }
        }, resolve).once('error', reject);
      });
      try {
        const { statusCode, headers } = response;
        if ([301, 302, 303, 307, 308].includes(statusCode) && headers.location) {
          url = parseUrl(headers.location, url);
          continue;
        }
        if (statusCode !== 200) {
          throw new ImageError(502, 'The remote server did not return an image.');
        }

        const chunks = [];
        let size = 0;
        for await (const chunk of response) {
          size += chunk.length;
          if (size > maxBytes) throw new ImageError(413, 'The image exceeds 12 MiB.');
          chunks.push(chunk);
        }
        return Buffer.concat(chunks);
      } finally {
        response.destroy();
      }
    }
    throw new ImageError(502, 'Too many redirects.');
  } catch (error) {
    if (error instanceof ImageError) throw error;
    if (signal.aborted) throw new ImageError(504, 'Image download timed out.');
    throw new ImageError(502, 'Could not retrieve the remote image.');
  }
}

export async function filterImageFromURL(inputURL) {
  const data = await download(inputURL);
  let jpeg;
  try {
    // Inspect the bytes before allocating a full bitmap. Ignore filename extensions.
    const { type, width, height } = imageSize(data);
    if (!['jpg', 'png', 'bmp'].includes(type)) throw new Error('Unsupported format');
    if (width * height > maxPixels) throw new ImageError(413, 'The image exceeds 12 megapixels.');
    const photo = await Jimp.fromBuffer(data);
    jpeg = await photo
      .resize({ w: 256, h: 256 })
      .greyscale()
      .getBuffer('image/jpeg', { quality: 60 });
  } catch (error) {
    if (error instanceof ImageError) throw error;
    throw new ImageError(422, 'Expected a readable JPEG, PNG or BMP image.');
  }

  const file = join(tmpdir(), `filtered-${randomUUID()}.jpg`);
  try {
    await writeFile(file, jpeg, { flag: 'wx', mode: 0o600 });
    return file;
  } catch (error) {
    if (error.code !== 'EEXIST') await deleteLocalFiles([file]);
    throw error;
  }
}

export async function deleteLocalFiles(files) {
  await Promise.all(files.map(file => rm(file, { force: true })));
}
