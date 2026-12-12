import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { config, resolveFromApi } from './config';
import { MONGO_MODELS } from './models';
import { log } from './log';

export type ColName = keyof typeof MONGO_MODELS;

type Row = { id: string };

const filePath = resolveFromApi('data', 'store.json');

function empty(): Record<ColName, Row[]> {
  return {
    users: [],
    refresh: [],
    projects: [],
    floorplans: [],
    rooms: [],
    furniture: [],
    catalog: [],
    simulations: [],
    analyses: [],
    recommendations: [],
    comments: [],
    likes: [],
    audit: [],
    rates: [],
    cache: [],
  };
}

export class Store {
  mode: 'file' | 'mongo' = 'file';
  private mem = empty();
  private writing: Promise<void> = Promise.resolve();

  async connect(): Promise<void> {
    if (config.mongoUri) {
      await mongoose.connect(config.mongoUri);
      this.mode = 'mongo';
      log.info('MongoDB connected');
      return;
    }
    this.mode = 'file';
    if (existsSync(filePath)) {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as Partial<Record<ColName, Row[]>>;
      this.mem = { ...empty(), ...parsed };
    }
    log.warn('MONGODB_URI missing — using file store at data/store.json');
  }

  private persist(): void {
    if (this.mode !== 'file' || config.isTest) return;
    const snapshot = JSON.stringify(this.mem);
    this.writing = this.writing.then(() => {
      mkdirSync(path.dirname(filePath), { recursive: true });
      writeFileSync(filePath, snapshot);
    });
  }

  async all<T extends Row>(name: ColName): Promise<T[]> {
    if (this.mode === 'mongo') {
      const docs = await MONGO_MODELS[name].find().lean();
      return docs.map((d) => fromMongo(d as { _id: string })) as T[];
    }
    return this.mem[name] as T[];
  }

  async find<T extends Row>(name: ColName, pred: (row: T) => boolean): Promise<T | null> {
    const rows = await this.all<T>(name);
    return rows.find(pred) ?? null;
  }

  async insert<T extends Row>(name: ColName, row: T): Promise<T> {
    if (this.mode === 'mongo') {
      await MONGO_MODELS[name].create(toMongo(row));
      return row;
    }
    this.mem[name].push(row);
    this.persist();
    return row;
  }

  async patch<T extends Row>(name: ColName, id: string, patch: Partial<T>): Promise<T | null> {
    if (this.mode === 'mongo') {
      const doc = await MONGO_MODELS[name].findByIdAndUpdate(id, { $set: patch }, { new: true }).lean();
      return doc ? (fromMongo(doc as { _id: string }) as T) : null;
    }
    const rows = this.mem[name];
    const i = rows.findIndex((r) => r.id === id);
    if (i < 0) return null;
    rows[i] = { ...rows[i], ...patch, id };
    this.persist();
    return rows[i] as T;
  }

  async remove(name: ColName, id: string): Promise<void> {
    if (this.mode === 'mongo') {
      await MONGO_MODELS[name].findByIdAndDelete(id);
      return;
    }
    this.mem[name] = this.mem[name].filter((r) => r.id !== id);
    this.persist();
  }

  async removeWhere<T extends Row = Row & Record<string, unknown>>(name: ColName, pred: (row: T) => boolean): Promise<void> {
    const rows = await this.all<T>(name);
    for (const row of rows.filter(pred)) await this.remove(name, row.id);
  }
}

function toMongo(row: Row): Record<string, unknown> {
  const { id, ...rest } = row as Record<string, unknown>;
  return { _id: id, ...rest };
}

function fromMongo(doc: { _id: string } & Record<string, unknown>): Row {
  const { _id, __v, ...rest } = doc as { _id: string; __v?: number };
  void __v;
  return { id: String(_id), ...rest };
}

export const store = new Store();
