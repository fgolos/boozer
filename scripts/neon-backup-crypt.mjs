import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { appendFile, open, unlink } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const magic = Buffer.from('BOOZER-BACKUP-1\n', 'ascii')
const saltBytes = 16
const nonceBytes = 12
const tagBytes = 16
const headerBytes = magic.length + saltBytes + nonceBytes
const keyText = process.env.BOOZER_BACKUP_KEY ?? ''
const key = Buffer.from(keyText, 'base64url')
const [mode, input, output, ...extra] = process.argv.slice(2)

if (!/^[A-Za-z0-9_-]{43}$/.test(keyText) || key.length !== 32 || key.toString('base64url') !== keyText) {
  throw new Error('BOOZER_BACKUP_KEY must be a canonical base64url-encoded 32-byte random key')
}
if (!['encrypt', 'decrypt'].includes(mode) || !input || !output || extra.length) {
  throw new Error('Usage: node neon-backup-crypt.mjs encrypt|decrypt INPUT OUTPUT')
}

let inputFile = await open(input, 'r')
let outputFile
let created = false
try {
  const stat = await inputFile.stat()
  if (!stat.isFile()) throw new Error('Input must be a regular file')

  let header
  let cipher
  let source
  if (mode === 'encrypt') {
    header = Buffer.concat([magic, randomBytes(saltBytes), randomBytes(nonceBytes)])
    const derived = hkdfSync('sha256', key, header.subarray(magic.length, magic.length + saltBytes), 'boozer-backup-v1', 32)
    cipher = createCipheriv('aes-256-gcm', derived, header.subarray(-nonceBytes))
    source = createReadStream(input)
  } else {
    if (stat.size < headerBytes + tagBytes) throw new Error('Encrypted backup is truncated')
    header = Buffer.alloc(headerBytes)
    const tag = Buffer.alloc(tagBytes)
    const headerRead = await inputFile.read(header, 0, header.length, 0)
    const tagRead = await inputFile.read(tag, 0, tag.length, stat.size - tagBytes)
    if (headerRead.bytesRead !== headerBytes || tagRead.bytesRead !== tagBytes || !header.subarray(0, magic.length).equals(magic)) {
      throw new Error('Invalid encrypted backup header')
    }
    const derived = hkdfSync('sha256', key, header.subarray(magic.length, magic.length + saltBytes), 'boozer-backup-v1', 32)
    cipher = createDecipheriv('aes-256-gcm', derived, header.subarray(-nonceBytes))
    cipher.setAuthTag(tag)
    source = stat.size === headerBytes + tagBytes
      ? Readable.from([])
      : createReadStream(input, { start: headerBytes, end: stat.size - tagBytes - 1 })
  }
  cipher.setAAD(header)

  outputFile = await open(output, 'wx', 0o600)
  created = true
  if (mode === 'encrypt') await outputFile.write(header, 0, header.length, 0)
  await outputFile.close()
  outputFile = undefined
  await inputFile.close()
  inputFile = undefined
  await pipeline(source, cipher, createWriteStream(output, { flags: 'a' }))
  if (mode === 'encrypt') await appendFile(output, cipher.getAuthTag())
} catch (error) {
  if (outputFile) await outputFile.close()
  if (created) await unlink(output)
  throw error
} finally {
  if (inputFile) await inputFile.close()
}
