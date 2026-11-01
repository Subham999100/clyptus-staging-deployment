import { BadRequestException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as path from 'path';
import { LocalStorageProvider } from './local-storage.provider';
import { S3StorageProvider } from './s3-storage.provider';
import { createStorageProvider } from './storage-provider.factory';
import { CloudStorageService } from './storage.service';

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn(async (_c: any, cmd: any, opts: any) => `https://signed.invalid/${cmd.input.Key}?exp=${opts.expiresIn}`),
}));

function make() {
  const send = jest.fn();
  const provider = new S3StorageProvider(
    { bucket: 'b', region: 'auto', endpoint: 'https://x.invalid', accessKeyId: 'AK', secretAccessKey: 'SK' },
    { send } as any,
  );
  return { provider, send };
}
const body = (b: Buffer) => ({ transformToByteArray: async () => new Uint8Array(b) });

describe('S3StorageProvider (mocked client)', () => {
  it('puts with private semantics (no ACL) and content type/metadata', async () => {
    const { provider, send } = make();
    send.mockResolvedValue({});
    await provider.putObject({ key: 'applications/a/b', buffer: Buffer.from('hi'), contentType: 'application/pdf', metadata: { m: '1' } });
    const input = send.mock.calls[0][0].input;
    expect(input).toMatchObject({ Bucket: 'b', Key: 'applications/a/b', ContentType: 'application/pdf', ContentLength: 2, Metadata: { m: '1' } });
    expect(input.ACL).toBeUndefined();
  });

  it('gets a buffer with content type and length', async () => {
    const { provider, send } = make();
    send.mockResolvedValue({ Body: body(Buffer.from('hello')), ContentType: 'image/png' });
    const r = await provider.getObject('k/1');
    expect(r.buffer.toString()).toBe('hello');
    expect(r).toMatchObject({ contentType: 'image/png', contentLength: 5 });
  });

  it('maps missing objects to NotFoundException and other failures to a controlled error', async () => {
    const { provider, send } = make();
    send.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NoSuchKey' }));
    await expect(provider.getObject('k/1')).rejects.toBeInstanceOf(NotFoundException);
    send.mockRejectedValueOnce(Object.assign(new Error('secret detail AK'), { name: 'AccessDenied', $metadata: { httpStatusCode: 403 } }));
    const err = await provider.getObject('k/1').catch((e) => e);
    expect(err).toBeInstanceOf(InternalServerErrorException);
    expect(String(err.message)).not.toContain('secret detail');
  });

  it('exists / delete semantics', async () => {
    const { provider, send } = make();
    send.mockResolvedValueOnce({});
    expect(await provider.objectExists('k/1')).toBe(true);
    send.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } }));
    expect(await provider.objectExists('k/1')).toBe(false);
    send.mockResolvedValueOnce({}).mockResolvedValueOnce({});
    expect(await provider.deleteObject('k/1')).toBe(true);
    send.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } })).mockResolvedValueOnce({});
    expect(await provider.deleteObject('k/2')).toBe(false);
  });

  it('signs download URLs with a bounded TTL', async () => {
    const { provider } = make();
    expect(await provider.getSignedDownloadUrl('k/1', 60)).toContain('exp=60');
    expect(await provider.getSignedDownloadUrl('k/1', 999999)).toContain('exp=3600');
    expect(await provider.getSignedDownloadUrl('k/1', 0)).toContain('exp=300');
  });

  it('rejects traversal and odd keys without calling the provider', async () => {
    const { provider, send } = make();
    for (const k of ['../x', '/abs', 'a/../b', 'a b', '']) {
      await expect(provider.getObject(k)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(send).not.toHaveBeenCalled();
  });
});

describe('storage provider selection', () => {
  const r2 = { R2_ACCESS_KEY_ID: 'a', R2_SECRET_ACCESS_KEY: 's', R2_BUCKET_NAME: 'bk', R2_ACCOUNT_ID: 'acc' };

  it('defaults to local outside production/staging', () => {
    expect(createStorageProvider({ NODE_ENV: 'development' }).type).toBe('local');
    expect(createStorageProvider({}).type).toBe('local');
  });

  it('refuses local (explicit or implicit) in production/staging unless ALLOW_LOCAL_STORAGE=true', () => {
    for (const NODE_ENV of ['production', 'staging']) {
      expect(() => createStorageProvider({ NODE_ENV })).toThrow(/ALLOW_LOCAL_STORAGE/);
      expect(() => createStorageProvider({ NODE_ENV, STORAGE_PROVIDER: 'local' })).toThrow(/refused/);
      expect(createStorageProvider({ NODE_ENV, STORAGE_PROVIDER: 'local', ALLOW_LOCAL_STORAGE: 'true' }).type).toBe('local');
    }
  });

  it('selects r2 and s3 with complete config', () => {
    expect(createStorageProvider({ STORAGE_PROVIDER: 'r2', ...r2 }).provider).toBeInstanceOf(S3StorageProvider);
    const s3 = createStorageProvider({ STORAGE_PROVIDER: 'S3', STORAGE_BUCKET: 'b', STORAGE_REGION: 'us-east-1', STORAGE_ACCESS_KEY: 'a', STORAGE_SECRET_KEY: 's' });
    expect(s3.type).toBe('s3');
  });

  it('fails at startup naming only variable names for incomplete r2/s3 config', () => {
    const e1 = (() => { try { createStorageProvider({ STORAGE_PROVIDER: 'r2', R2_ACCESS_KEY_ID: 'topsecretvalue' }); } catch (e: any) { return e.message; } })();
    expect(e1).toContain('R2_SECRET_ACCESS_KEY');
    expect(e1).toContain('R2_BUCKET_NAME');
    expect(e1).not.toContain('topsecretvalue');
    expect(() => createStorageProvider({ STORAGE_PROVIDER: 'r2', ...r2, R2_ACCOUNT_ID: '' })).toThrow(/R2_ENDPOINT or R2_ACCOUNT_ID/);
    expect(() => createStorageProvider({ STORAGE_PROVIDER: 's3' })).toThrow(/STORAGE_BUCKET.*STORAGE_ACCESS_KEY/);
    expect(() => createStorageProvider({ STORAGE_PROVIDER: 'gcs' })).toThrow(/Unsupported/);
  });

  it('CloudStorageService fails construction on a bad selection and exposes signed URLs only for signing providers', async () => {
    expect(() => new CloudStorageService(new ConfigService({ NODE_ENV: 'production', STORAGE_PROVIDER: 'r2' }))).toThrow(/R2_ACCESS_KEY_ID/);
    const local = new CloudStorageService(new ConfigService({ STORAGE_PROVIDER: 'local' }));
    expect(await local.getSignedDownloadUrl('a/b')).toBeNull();
    const svc = new CloudStorageService(new ConfigService({ STORAGE_PROVIDER: 'r2', ...r2 }));
    expect(svc.getStorageProviderType()).toBe('r2');
    expect(await svc.getSignedDownloadUrl('applications/a/b', 120)).toContain('exp=120');
  });
});

describe('LocalStorageProvider traversal hardening', () => {
  it('rejects sibling-prefix escapes', async () => {
    const base = path.resolve(process.cwd(), 'tmp_vault_sep');
    const p = new LocalStorageProvider(base);
    await expect(p.getObject('..\\tmp_vault_sep_evil\\x')).rejects.toThrow(/traversal/i);
    await expect(p.getObject('/etc/passwd')).rejects.toThrow(/traversal/i);
  });
});
