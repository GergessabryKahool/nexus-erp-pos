import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { normalizeImageDataUrl } from '../src/lib/server/images';

test('image normalization accepts raster images and stores stripped WebP output',async()=>{
 const png=await sharp({create:{width:1,height:1,channels:3,background:{r:12,g:34,b:56}}}).png().toBuffer();
 const dataUrl=`data:image/png;base64,${png.toString('base64')}`;
 const result=await normalizeImageDataUrl(dataUrl);
 assert.equal(result.contentType,'image/webp');
 assert.ok(result.data.length>0);
 assert.equal(result.data.toString('ascii',8,12),'WEBP');
});

test('image normalization rejects unsupported MIME types, malformed data, and oversized images',async()=>{
 const png=await sharp({create:{width:1,height:1,channels:3,background:{r:12,g:34,b:56}}}).png().toBuffer();
 await assert.rejects(normalizeImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='));
 await assert.rejects(normalizeImageDataUrl('data:image/png;base64,not-base64!'));
 await assert.rejects(normalizeImageDataUrl(`data:image/png;base64,${png.toString('base64')}`,8));
});
