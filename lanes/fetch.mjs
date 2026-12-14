import {exchange} from "./exchange.mjs";
import { readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { analyze } from "./core.mjs";
import { render } from "./report.mjs";
import { team, teamReport } from "./team.mjs";
const token = process.env.STRATZ_API_TOKEN;
async function api(query, variables) {
	const r = await fetch("https://api.stratz.com/graphql", {
		method: "POST",
		redirect: "error",
		signal: AbortSignal.timeout(25000),
		headers: {
			"Content-Type": "application/json",
			"User-Agent": "STRATZ_API",
			Authorization: "Bearer " + token,
		},
		body: JSON.stringify({ query, variables }),
	});
	if (!r.ok) throw Error("HTTP " + r.status);
	const payload = await r.json();
	if (payload.errors?.length || !payload.data) throw Error("GraphQL error");
	return payload.data;
}
async function main() {
	const [account, yearText, out, zone = "Europe/Minsk"] = process.argv.slice(2);
	const id = Number(account),
		year = Number(yearText);
	if (
		!token ||
		!out ||
		!/^\d{1,10}$/.test(account) ||
		id < 1 ||
		id >= 4294967295 ||
		!Number.isInteger(year) ||
		year < 2011 ||
		year > new Date().getUTCFullYear() + 1
	)
		throw Error(
			"Set STRATZ_API_TOKEN and pass ACCOUNT_ID YEAR OUTPUT.html [TIMEZONE] [--team]",
		);
	const fmt = new Intl.DateTimeFormat("en", {
		year: "numeric",
		timeZone: zone,
	});
	const teammates = process.argv[6] === "--team";
	const query = await readFile(
		new URL(teammates ? "team.graphql" : "history.graphql", import.meta.url),
		"utf8",
	);
	const rows = [],
		seen = new Set();
	let reason = "Лимит 50 страниц, неполная выборка",
		previous = Infinity;
	for (let skip = 0; skip < 1000; skip += 20) {
		try {
			const page = (await api(query, { id, take: 20, skip })).player?.matches;
			if (!Array.isArray(page) || page.length > 20)
				throw Error("Unexpected player response");
			if (!page.length) {
				reason = "Конец видимого списка";
				break;
			}
			for (const m of page) {
				if (
					!Number.isSafeInteger(m?.id) ||
					m.id <= 0 ||
					!Number.isSafeInteger(m.startDateTime) ||
					m.startDateTime <= 0 ||
					m.startDateTime > 253402300799 ||
					!Array.isArray(m.players) ||
					!Array.isArray(m.me)
				)
					throw Error("Bad row");
				if (m.players.length === 1 && m.me.length === 1)
					throw Error("Roster collapsed");
				if (m.startDateTime > previous) throw Error("Unstable page order");
				previous = m.startDateTime;
			}
			if (page.every((m) => seen.has(m.id))) throw Error("Repeated page");
			rows.push(...page);
			for (const m of page) seen.add(m.id);
			if (Number(fmt.format(previous * 1000)) < year) {
				reason = "Достигнута нижняя граница года";
				break;
			}
			await delay(800);
		} catch (e) {
			if (!rows.length) throw e;
			console.error("Stopped at offset", skip, e.message);
			reason = "Загрузка прервана, неполная выборка";
			break;
		}
	}
	if (!rows.length) throw Error("No visible history");
	if (out.endsWith(".dwr.json")) {
		const data=exchange(rows,id,year,zone,teammates,/^(Лимит|Загрузка)/.test(reason));
		await writeFile(out, JSON.stringify(data), {flag:"wx",mode:0o600});
		console.log({matches:data.observations.length,reason});
		return;
	}
	const stats = analyze(rows, year, zone);
	let names = {};
	if (!reason.startsWith("Загрузка прервана"))
		try {
			const catalog = (await api("{constants{heroes{id displayName}}}"))
				.constants.heroes;
			names = Object.fromEntries(catalog.map((h) => [h.id, h.displayName]));
		} catch {
			console.error("Hero catalog unavailable, using numeric IDs");
		}
	const html = teammates
		? teamReport(team(rows, year, zone, id), names, { year, zone, reason })
		: render(stats, names, { year, zone, reason });
	await writeFile(out, html, {
		flag: "wx",
		mode: 0o600,
	});
	console.log({
		matches: stats.total,
		duos: stats.duos,
		known: stats.known,
		reason,
	});
}
main().catch((e) => {
	console.error(e.message);
	process.exitCode = 1;
});
