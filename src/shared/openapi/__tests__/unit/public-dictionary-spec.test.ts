import { createRoute } from '@hono/zod-openapi';
import { describe, expect, it } from 'vitest';
import { createOpenApiApp } from '../../openapi-app';
import {
  PUBLIC_DICTIONARY_DESCRIPTION,
  PUBLIC_DICTIONARY_PATHS,
  toPublicDictionaryOpenApi,
} from '../../public-dictionary-spec';

const wordSchema = { $ref: '#/components/schemas/Word' };

function fixture() {
  return {
    openapi: '3.0.0',
    info: { title: 'Kamus', version: '1.0.0', description: 'spek penuh' },
    paths: {
      '/api/v1/words': {
        get: { summary: 'daftar', responses: { '200': { description: 'ok' } } },
        post: { summary: 'buat', responses: { '201': { description: 'ok' } } },
        parameters: [{ name: 'limit', in: 'query' }],
      },
      '/api/v1/words/search': {
        get: { summary: 'cari', responses: { '200': { description: 'ok' } } },
      },
      '/api/v1/words/lemma/:lemma': {
        get: { summary: 'lemma', responses: { '200': { description: 'ok' } } },
      },
      '/api/v1/words/:id': {
        get: { summary: 'detail', responses: { '200': { description: 'ok' } } },
        delete: { summary: 'hapus', responses: { '204': { description: 'ok' } } },
      },
      '/api/v1/words/latest': {
        get: { summary: 'terbaru', responses: { '200': { description: 'ok' } } },
      },
      '/api/v1/admin/words': {
        get: { summary: 'admin', responses: { '200': { description: 'ok' } } },
      },
    },
    components: { schemas: { Word: wordSchema } },
    servers: [{ url: 'http://localhost:3000' }],
  };
}

describe('path OpenAPI setelah mount', () => {
  it('prefix /api/v1/words + :param jadi kunci allowlist', () => {
    const sub = createOpenApiApp();
    sub.openapi(
      createRoute({
        method: 'get',
        path: '/lemma/:lemma',
        responses: { 200: { description: 'ok' } },
      }),
      (c) => c.json({ ok: true }),
    );
    sub.openapi(
      createRoute({
        method: 'get',
        path: '/search',
        responses: { 200: { description: 'ok' } },
      }),
      (c) => c.json({ ok: true }),
    );
    const root = createOpenApiApp();
    root.route('/api/v1/words', sub);
    const doc = root.getOpenAPIDocument({
      openapi: '3.0.0',
      info: { title: 't', version: '1.0.0' },
    });
    const filtered = toPublicDictionaryOpenApi(doc, 'https://api.sambasku.com');
    expect(filtered.paths['/api/v1/words/search']?.get).toBeTruthy();
    expect(filtered.paths['/api/v1/words/lemma/{lemma}']?.get).toBeTruthy();
    expect(filtered.paths['/api/v1/words/lemma/:lemma']).toBeUndefined();
  });
});

describe('toPublicDictionaryOpenApi', () => {
  it('menyisakan empat GET baca kamus dan membuang method lain', () => {
    const out = toPublicDictionaryOpenApi(fixture(), 'https://api.sambasku.com');
    expect(Object.keys(out.paths).sort()).toEqual([...PUBLIC_DICTIONARY_PATHS].sort());
    expect(out.paths['/api/v1/words']).toEqual({
      get: { summary: 'daftar', responses: { '200': { description: 'ok' } } },
      parameters: [{ name: 'limit', in: 'query' }],
    });
    expect(out.paths['/api/v1/words/{id}']).toEqual({
      get: { summary: 'detail', responses: { '200': { description: 'ok' } } },
    });
    expect(out.paths['/api/v1/words/latest']).toBeUndefined();
    expect(out.paths['/api/v1/admin/words']).toBeUndefined();
  });

  it('menjaga components dan mengisi server plus deskripsi publik', () => {
    const source = fixture();
    const out = toPublicDictionaryOpenApi(source, 'https://api.sambasku.com');
    expect(out.components).toBe(source.components);
    expect(out.servers).toEqual([{ url: 'https://api.sambasku.com' }]);
    expect(out.info.description).toBe(PUBLIC_DICTIONARY_DESCRIPTION);
    expect(out.info.title).toBe('Kamus');
  });
});
