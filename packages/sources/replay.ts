import { uncompress } from "snappyjs";
import { heroId } from "../catalog";
import { identity, parseSeason } from "../core/schema";

const cap = 2 * 1024 * 1024;
function requireValid(value: unknown): asserts value {
  if (!value) throw Error("Повреждены метаданные реплея.");
}
class Reader {
  pos = 0;
  constructor(readonly data: Uint8Array) {}
  take(length: number) {
    requireValid(length >= 0 && this.pos + length <= this.data.length);
    return this.data.subarray(this.pos, (this.pos += length));
  }
  varint(max = 10) {
    let n = 0n;
    for (let i = 0; i < max; i++) {
      const b = this.data[this.pos++];
      requireValid(
        b !== undefined &&
          !(i === 9 && b > 1) &&
          !(max === 5 && i === 4 && b > 15),
      );
      n |= BigInt(b & 127) << BigInt(i * 7);
      if (b < 128) return n;
    }
    throw Error("Некорректный varint.");
  }
}
// Only the fields used from CDemoFileInfo, CGameInfo and CPlayerInfo.
// Unknown length-delimited data stays opaque, including player names.
function message(bytes: Uint8Array) {
  const r = new Reader(bytes),
    fields = new Map<number, (bigint | Uint8Array)[]>();
  let count = 0;
  while (r.pos < bytes.length) {
    const tag = Number(r.varint(5)),
      id = tag >>> 3,
      wire = tag & 7;
    requireValid(id && ++count <= 4096);
    const list = fields.get(id) ?? [];
    if (wire === 0) list.push(r.varint());
    else if (wire === 2) list.push(r.take(Number(r.varint(5))));
    else if (wire === 1 || wire === 5) r.take(wire === 1 ? 8 : 4);
    else throw Error("Неизвестный тип поля реплея.");
    fields.set(id, list);
  }
  function one(id: number) {
    const list = fields.get(id);
    if (!list) return;
    requireValid(list.length === 1);
    return list[0];
  }
  return {
    number(id: number) {
      const v = one(id);
      requireValid(v === undefined || typeof v === "bigint");
      return v ?? 0n;
    },
    bytes(id: number) {
      const v = one(id);
      requireValid(v instanceof Uint8Array);
      return v;
    },
    players() {
      const list = fields.get(4) ?? [];
      requireValid(list.length <= 64);
      return list.map((b) => {
        requireValid(b instanceof Uint8Array);
        return message(b);
      });
    },
  };
}
export type SliceReader = (
  offset: number,
  length: number,
) => Promise<Uint8Array>;
export async function replay(read: SliceReader, size: number, account: string) {
  const owner = identity(account);
  if (!owner || owner.accountId === "4294967295")
    throw Error("Укажи ID игрока для реплея.");
  const header = await read(0, 12);
  requireValid(
    header.length === 12 &&
      new TextDecoder().decode(header.subarray(0, 8)) === "PBDEMS2\0",
  );
  const offset = new DataView(header.buffer, header.byteOffset).getUint32(
    8,
    true,
  );
  requireValid(offset >= 12 && offset < size);
  const r = new Reader(await read(offset, Math.min(15, size - offset)));
  const cmd = r.varint(5);
  requireValid(cmd === 2n || cmd === 66n);
  r.varint(5);
  const length = Number(r.varint(5));
  requireValid(length > 0 && length <= cap && offset + r.pos + length <= size);
  const payload = await read(offset + r.pos, length);
  requireValid(payload.length === length);
  if (cmd === 66n) requireValid(new Reader(payload).varint(5) <= BigInt(cap));
  const info = message(cmd === 66n ? uncompress(payload, cap) : payload);
  const game = message(message(info.bytes(4)).bytes(4));
  const players = game
    .players()
    .filter((p) => String(p.number(4)) === owner.steamId);
  if (players.length !== 1 || players[0].number(3) !== 0n)
    throw Error("В реплее нет однозначного участника с этим ID.");
  const p = players[0],
    side = Number(p.number(5)),
    winner = Number(game.number(3)),
    mode = Number(game.number(2)),
    end = Number(game.number(11));
  requireValid(end > 0 && end <= 4294967295);
  const team = side === 2 ? "radiant" : side === 3 ? "dire" : null;
  const won =
    team && [1, 2, 3, 4, 5, 22, 23].includes(mode) && [2, 3].includes(winner)
      ? side === winner
      : null;
  return {
    source: "dem",
    matchId: String(game.number(1)),
    start: null,
    end: new Date(end * 1000).toISOString(),
    duration: null,
    kills: null,
    deaths: null,
    assists: null,
    team,
    won,
    mode: mode || null,
    lobby: null,
    heroId: heroId(new TextDecoder().decode(p.bytes(1))),
  };
}
export function replaySeason(
  accountId: string,
  rows: Awaited<ReturnType<typeof replay>>[],
  skipped: number,
) {
  return parseSeason({
    format: "dota-wrapped",
    version: 1,
    accountId,
    createdAt: new Date().toISOString(),
    sources: [
      {
        id: "dem",
        kind: "replay",
        parser: "trailer-1",
        upstream: null,
        identity: "matched",
        scope: "selected-files",
        skipped,
      },
    ],
    observations: rows,
  });
}
