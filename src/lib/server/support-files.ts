import { createHash } from 'node:crypto';
import sharp from 'sharp';

export const MAX_SUPPORT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_SUPPORT_FILES_PER_MESSAGE = 3;
export const MAX_SUPPORT_UPLOAD_BYTES = 16 * 1024 * 1024;
export const MAX_SUPPORT_UPLOADS_PER_HOUR = 30;

export type AllowedSupportFile = { contentType: 'image/jpeg'|'image/png'|'image/webp'|'application/pdf'; extension: string };

export function detectSupportFileType(bytes: Uint8Array): AllowedSupportFile | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { contentType: 'image/jpeg', extension: '.jpg' };
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return { contentType: 'image/png', extension: '.png' };
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return { contentType: 'image/webp', extension: '.webp' };
  if (bytes.length >= 5 && ascii(bytes, 0, 5) === '%PDF-') return { contentType: 'application/pdf', extension: '.pdf' };
  return null;
}

function ascii(bytes: Uint8Array, start: number, end: number) {
  return String.fromCharCode(...bytes.subarray(start, end));
}

export function safeSupportFileName(originalName: string, extension: string) {
  const normalized = originalName.normalize('NFKC').replace(/[\\/]/g, '_');
  const withoutExtension = normalized.replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^[_\.]+/, '').slice(0, 80);
  return `${withoutExtension || 'attachment'}${extension}`;
}

export function supportFileSha256(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex');
}

export async function normalizeSupportAttachment(originalName:string,claimedType:string,source:Uint8Array) {
  const detected=detectSupportFileType(source);
  if(!detected)throw new Error('VALIDATION:Only JPG, PNG, WebP, and PDF files are allowed.');
  const claimed=claimedType.toLowerCase();
  if(claimed&&claimed!==detected.contentType&&claimed!=='application/octet-stream')throw new Error('VALIDATION:File content does not match its declared type.');
  let bytes:Buffer;
  let contentType:AllowedSupportFile['contentType'];
  let extension:string;
  if(detected.contentType==='application/pdf'){
    bytes=Buffer.from(source);contentType='application/pdf';extension='.pdf';
  }else{
    try{
      bytes=await sharp(Buffer.from(source),{limitInputPixels:16_000_000,failOn:'error'})
        .rotate().resize({width:2400,height:2400,fit:'inside',withoutEnlargement:true})
        .webp({quality:82}).toBuffer();
    }catch{throw new Error('VALIDATION:Image data is invalid or its dimensions are too large.');}
    contentType='image/webp';extension='.webp';
  }
  if(bytes.length<1||bytes.length>MAX_SUPPORT_FILE_BYTES)throw new Error('VALIDATION:Processed attachment must be no larger than 5 MB.');
  return {name:safeSupportFileName(originalName,extension),contentType,bytes,sha256:supportFileSha256(bytes)};
}
