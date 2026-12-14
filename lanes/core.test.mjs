import test from "node:test";
import assert from "node:assert/strict";
import { analyze, classify, compare, physical, outcome } from "./core.mjs";
function match() {
	const players = Array.from({ length: 10 }, (_, i) => ({
		playerSlot: i < 5 ? i : i + 123,
		heroId: i + 1,
		isRadiant: i < 5,
		lane: ["OFF_LANE", "OFF_LANE", "MID_LANE", "SAFE_LANE", "SAFE_LANE"][i % 5],
		position: "POSITION_1",
	}));
	return {
		id: 123,
		startDateTime: Date.UTC(2025, 11, 31, 22) / 1000,
		gameMode: "TURBO",
		me: [players[9]],
		players,
		didRadiantWin: true,
		topLaneOutcome: "DIRE_STOMP",
		bottomLaneOutcome: "TIE",
	};
}
test("Dire safe meets Radiant off on top, not enemy safe", () => {
	const m = match();
	m.players.reverse();
	const r = classify(m);
	assert.deepEqual(r.pair, [1, 2]);
	assert.equal(r.partner, 9);
	assert.equal(r.lane, "W");
	assert.equal(r.game, "L");
	assert.equal(physical({ lane: "OFF_LANE", isRadiant: false }), "bottom");
	assert.equal(outcome("RADIANT_VICTORY", false), "L");
	assert.equal(outcome("TIE", true), "D");
	assert.equal(outcome("OTHER", true), null);
});
test("reject ambiguous participants without inventing evidence", () => {
	for (const [mutate, why] of [
		[(m) => (m.me = []), "owner"],
		[(m) => m.players.pop(), "owner"],
		[(m) => (m.players[2].lane = "ROAMING"), "uncertain"],
		[(m) => (m.players[2].lane = "OFF_LANE"), "shape"],
		[(m) => (m.players[1].heroId = 1), "roster"],
		[(m) => (m.me[0].position = null), "position"],
		[(m) => (m.gameMode = "EVENT"), "mode"],
	]) {
		const m = match();
		mutate(m);
		const r = classify(m);
		assert.equal(r.reason, why);
		assert.equal(r.pair, null);
	}
});
test("year boundaries, duplicates and conflicts", () => {
	const a = match(),
		b = { ...a, didRadiantWin: false };
	assert.equal(analyze([a, a], 2026, "Europe/Minsk").duos, 1);
	assert.equal(analyze([a], 2026, "UTC").total, 0);
	assert.equal(analyze([a, b, a], 2026, "Europe/Minsk").total, 0);
});
test("draws count, missing outcomes and rare pairs do not, ties retained", () => {
	const rows = (key, s) => [...s].map((lane) => ({ pair: key, lane }));
	let a = rows("1,2", "WDDLL"),
		b = rows("3,4", "WLWLL");
	assert.deepEqual(
		compare([...a, ...b, ...rows("5,6", "LLL??")], "pair", "lane").leaders.map(
			(x) => x.key,
		),
		["1,2"],
	);
	assert.deepEqual(compare(a, "pair", "lane").leaders, []);
	assert.equal(
		compare([...a, ...rows("3,4", "WLLLL")], "pair", "lane").leaders.length,
		2,
	);
});
test("physical lanes resolved before comparing both sides, no mode mixing", () => {
	const a = match(),
		b = match();
	b.id = 124;
	b.gameMode = "SINGLE_DRAFT";
	b.topLaneOutcome = null;
	const r = analyze([a, b], 2026, "Europe/Minsk");
	assert.equal(r.contexts.length, 2);
	assert.equal(r.known, 1);
	assert.equal(r.duos, 2);
});
test("enemy and teammate samples remain separate, chronological order cannot change rankings", () => {
	const rows = Array.from({ length: 10 }, (_, i) => {
		const a = match();
		a.id = i + 1;
		if (i >= 5) {
			a.players[0].heroId = 81;
			a.players[1].heroId = 82;
			a.players[8].heroId = 85;
			a.topLaneOutcome = "RADIANT_VICTORY";
		}
		return a;
	});
	const a = analyze(rows, 2026, "Europe/Minsk");
	assert.deepEqual(a, analyze(rows.reverse(), 2026, "Europe/Minsk"));
	const c = a.contexts[0];
	assert.equal(c.lane.leaders[0].key, "81,82");
	assert.equal(c.game.leaders.length, 2);
	assert.equal(c.ally.leaders[0].key, "9");
	assert.equal(c.enemy.leaders.length, 2);
});
import { team, teamReport } from "./team.mjs";
function party() {
	const m = match();
	m.players.forEach((p, i) => {
		p.steamAccountId = i + 10;
		p.steamAccount = { name: "<test>" };
		p.partyId = i >= 8 ? 0 : null;
	});
	return m;
}
test("zero party ID, same names, empty tags, duplicate matches and escaped report", () => {
	const a = party(),
		b = party();
	b.id++;
	b.players[8].steamAccount.name = "B";
	const r = team([a, a, b], 2026, "Europe/Minsk", 19);
	assert.equal(r.friends.length, 4);
	assert.equal(r.withParty, 2);
	assert.equal(r.friends.find((p) => p.id === 18).party, 2);
	assert.equal(r.friends.find((p) => p.id === 17).party, 0);
	assert.equal(r.friends.find((p) => p.id === 18).lanes, 2);
	const html = teamReport(
		r,
		{},
		{ year: 2026, zone: "Europe/Minsk", reason: "test" },
	);
	assert.ok(!html.includes("<test>") && html.includes("&lt;test&gt;"));
});
test("shared tag across teams and unidentifiable accounts do not create a stack", () => {
	const a = party();
	a.players[0].partyId = 0;
	a.players[7].steamAccountId = 0;
	const r = team([a], 2026, "Europe/Minsk", 19);
	assert.equal(r.withParty, 0);
	assert.equal(r.friends.length, 3);
	assert.equal(team([a], 2026, "Europe/Minsk", 12).eligible, 0);
});
test("an ally can reappear as an opponent without double counting", () => {
	const a = party(),
		b = party();
	b.id++;
	b.startDateTime += 1800;
	b.players[8].steamAccountId = 11;
	b.players[1].steamAccountId = 18;
	const r = team([b, a], 2026, "Europe/Minsk", 19);
	assert.equal(r.sideChanges.find((s) => s.prev.id === 18).gap, 1800);
	assert.equal(r.friends.find((p) => p.id === 18).n, 1);
});

import { exchange } from "./exchange.mjs";
test("private transfer strips names, account IDs of others and entire rosters", () => {
 const a=party(),b=party();
 b.id++;
 const data=exchange([a,b,a],19,2026,"Europe/Minsk",true);
 assert.equal(data.observations.length,2);
 assert.equal(data.observations[0].opponents,"1,2");
 assert.equal(data.observations[0].laneResult,"win");
 assert.equal(data.social.party,2);
 assert.equal(data.social.together,2);
 assert.doesNotMatch(JSON.stringify(data),/steamAccount|<test>|partyId|players|playerSlot/);
 assert.equal(exchange([a],19,2026,"Europe/Minsk").social,undefined);
});

import {service} from "../apps/api/season.mjs";
const origin="https://test.github.io";
const call=(site=origin)=>new Request("https://test.example/season?id=123&year=2026&zone=Europe%2FMinsk",{headers:{Origin:site}});
function publicGame(id){
 const m=match();m.id=id;
 m.players.forEach((p,i)=>{
 p.steamAccountId=i===9?123:3000000+i;
 p.partyId=i>=8?3:null;
 p.steamAccount={name:i===8?"Teammate":"Unrelated"};
 });
 return m;
}
test("profile service restricts origin, rechecks pagination, returns lanes and nicknames without other IDs",async()=>{
 const offsets=[];
 const api=service({token:"test-value",origin,pace:0,request:async(url,init)=>{
 assert.equal(url,"https://api.stratz.com/graphql");
 assert.equal(init.headers.Authorization,"Bearer test-value");
 const {variables}=JSON.parse(init.body);
 offsets.push(variables.skip);
 return Response.json({data:{player:{matches:variables.skip?[]:[publicGame(1),publicGame(2)]}}});
 }});
 assert.equal((await api(call("https://other.example"))).status,403);
 const response=await api(call());
 assert.equal(response.status,200);
 const data=await response.json();
 assert.equal(data.season.observations[0].partner,9);
 assert.equal(data.season.observations[0].laneResult,"win");
 assert.equal(data.games[0].allies.find(a=>a.hero===9).party,true);
 assert.match(JSON.stringify(data),/Teammate/);
 assert.doesNotMatch(JSON.stringify(data),/3000008|test-value/);
 await api(call());
 assert.deepEqual(offsets,[0,20,0]);
});
test("profile service treats GraphQL errors as failures and marks interrupted seasons",async()=>{
 let count=0;
 const api=service({token:"test",origin,pace:0,request:async()=>Response.json(++count===2?{data:{player:{matches:[publicGame(1)]}}}:{errors:[{message:"hidden"}]})});
 assert.equal((await api(call())).status,502);
 const partial=await (await api(call())).json();
 assert.equal(partial.season.sources[0].partial,true);
 assert.equal(partial.games.length,1);
 assert.equal((await api(call())).status,502);
});

test("STRATZ 429 blocks new scans and exposes the retry delay across origins", async () => {
  let calls = 0;
  const api = service({token:"test", origin, pace:0, request:async()=>{
    calls++;
    return new Response(null,{status:429,headers:{"Retry-After":"120"}});
  }});
  assert.equal((await api(new Request("https://test.example/health"))).status,200);
  for(let i=0;i<2;i++){
    const response=await api(call());
    assert.equal(response.status,429);
    assert.equal(response.headers.get("X-Season-Limit"),"quota");
    assert.ok(Number(response.headers.get("Retry-After"))>=119);
    assert.match(response.headers.get("Access-Control-Expose-Headers"),/Retry-After/);
  }
  assert.equal(calls,1);
});
test("GraphQL throttling preserves the first page with a limit notice",async()=>{
  let calls=0;
  const api=service({token:"test",origin,pace:0,request:async()=>Response.json(++calls===1?{data:{player:{matches:[publicGame(1)]}}}:{errors:[{extensions:{code:"RATE_LIMITED"}}]})});
  const response=await api(call());
  assert.equal(response.status,200);
  assert.equal(response.headers.get("X-Season-Limit"),"quota");
  const result=await response.json();
  assert.equal(result.season.sources[0].partial,true);
  assert.equal(result.games.length,1);
  assert.equal((await api(call())).status,429);
  assert.equal(calls,2);
});
test("duplicate concurrent requests do not spend the upstream budget twice",async()=>{
  let release;
  const waiting=new Promise(resolve=>{release=resolve});
  const api=service({token:"test",origin,pace:0,request:async()=>{await waiting;return Response.json({data:{player:{matches:[]}}})}});
  const first=api(call());
  const second=await api(call());
  assert.equal(second.status,429);
  assert.equal(second.headers.get("X-Season-Limit"),"busy");
  release();
  assert.equal((await first).status,200);
});
