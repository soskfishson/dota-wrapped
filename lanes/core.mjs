const slots = new Set([0, 1, 2, 3, 4, 128, 129, 130, 131, 132]);
const modes = new Set([
	"TURBO",
	"ALL_PICK",
	"ALL_PICK_RANKED",
	"SINGLE_DRAFT",

]);
const positive = (x) => Number.isSafeInteger(x) && x > 0;
export function physical(p) {
	if (typeof p.isRadiant !== "boolean") return null;
	if (p.lane === "MID_LANE") return "mid";
	if (!["SAFE_LANE", "OFF_LANE"].includes(p.lane)) return null;
	return (p.lane === "SAFE_LANE") === p.isRadiant ? "bottom" : "top";
}
export function outcome(label, radiant) {
	if (label === "TIE") return "D";
	if (!/^(DIRE|RADIANT)_(VICTORY|STOMP)$/.test(label)) return null;
	return label.startsWith("RADIANT") === radiant ? "W" : "L";
}
export function classify(m) {
	const row = {
		mode: m.gameMode,
		position: null,
		game: null,
		lane: null,
		side: null,
		pair: null,
		partner: null,
	};
	const fail = (reason) => ({ ...row, reason });
	if (!modes.has(m.gameMode)) return fail("mode");
	if (!Array.isArray(m.me) || m.me.length !== 1 || !Array.isArray(m.players))
		return fail("owner");
	const [owner] = m.me,
		matches = m.players.filter((p) => p?.playerSlot === owner?.playerSlot);
	if (
		matches.length !== 1 ||
		!slots.has(owner?.playerSlot) ||
		!positive(owner.heroId)
	)
		return fail("owner");
	const [p] = matches;
	if (p.heroId !== owner.heroId || p.isRadiant !== p.playerSlot < 128)
		return fail("owner");
	row.game =
		typeof m.didRadiantWin === "boolean"
			? m.didRadiantWin === p.isRadiant
				? "W"
				: "L"
			: null;
	if (/^POSITION_[1-5]$/.test(p.position))
		row.position = Number(p.position.at(-1));
	const all = m.players;
	if (
		all.length !== 10 ||
		all.some(
			(q) =>
				!slots.has(q?.playerSlot) ||
				q.isRadiant !== q.playerSlot < 128 ||
				!positive(q.heroId),
		) ||
		new Set(all.map((q) => q.playerSlot)).size !== 10 ||
		new Set(all.map((q) => q.heroId)).size !== 10
	)
		return fail("roster");
	if (!row.position) return fail("position");
	if (all.some((q) => !physical(q))) return fail("uncertain");
	row.side = physical(p);
	row.relative = p.lane;
	if (row.side === "mid") return fail("mid");
	const here = all.filter((q) => physical(q) === row.side);
	const enemies = here.filter((q) => q.isRadiant !== p.isRadiant);
	if (here.length !== 4 || enemies.length !== 2) return fail("shape");
	row.pair = enemies.map((q) => q.heroId).sort((a, b) => a - b);
	row.partner = here.find((q) => q !== p && q.isRadiant === p.isRadiant).heroId;
	row.lane = outcome(m[row.side + "LaneOutcome"], p.isRadiant);
	return row;
}
export function group(rows, key) {
	const g = new Map();
	for (const row of rows) {
		const k = key(row);
		if (!g.has(k)) g.set(k, []);
		g.get(k).push(row);
	}
	return g;
}
export function summarize(rows, metric) {
	const count = (letter) => rows.filter((r) => r[metric] === letter).length;
	const w = count("W"),
		l = count("L"),
		d = count("D");
	return { w, l, d, n: w + l + d };
}
export function compare(rows, kind, metric) {
	const out = [];
	for (const [key, list] of group(rows, (r) => String(r[kind]))) {
		const stats = summarize(list, metric);
		if (stats.n >= 5) out.push({ key, ...stats });
	}
	const direction = kind === "partner" ? -1 : 1;
	out.sort(
		(a, b) =>
			direction * (a.w * b.n - b.w * a.n) ||
			b.n - a.n ||
			a.key.localeCompare(b.key),
	);
	return {
		eligible: out.length,
		leaders:
			out.length < 2
				? []
				: out.filter((r) => r.w * out[0].n === out[0].w * r.n),
	};
}
export function analyze(raw, year, zone) {
	const fmt = new Intl.DateTimeFormat("en", {
		year: "numeric",
		timeZone: zone,
	});
	const rows = [];
	let conflicts = 0;
	for (const [id, list] of group(raw, (m) => m.id)) {
		if (
			!positive(id) ||
			list.some((m) => JSON.stringify(m) !== JSON.stringify(list[0]))
		) {
			conflicts++;
			continue;
		}
		const m = list[0];
		if (!positive(m.startDateTime) || m.startDateTime > 253402300799)
			throw Error("Invalid match date");
		if (Number(fmt.format(m.startDateTime * 1000)) === year)
			rows.push(classify(m));
	}
	const contexts = [];
	for (const [key, list] of group(
		rows.filter((r) => r.pair),
		(r) => [r.mode, r.position, r.relative].join("/"),
	)) {
		const many = (kind) =>
			[...group(list, (r) => String(r[kind]))]
				.map(([key, records]) => ({
					key,
					meetings: records.length,
					lane: summarize(records, "lane"),
					game: summarize(records, "game"),
				}))
				.sort((a, b) => b.meetings - a.meetings || a.key.localeCompare(b.key));
		const opponents = list.flatMap((r) =>
			r.pair.map((enemy) => ({ ...r, enemy })),
		);
		contexts.push({
			enemy: compare(opponents, "enemy", "lane"),
			key,
			n: list.length,
			pairs: many("pair"),
			partners: many("partner"),
			lane: compare(list, "pair", "lane"),
			game: compare(list, "pair", "game"),
			ally: compare(list, "partner", "lane"),
		});
	}
	const positions = [1, 2, 3, 4, 5].map((position) => {
		const list = rows.filter((r) => r.position === position);
		return { position, n: list.length, game: summarize(list, "game") };
	});
	return {
		total: rows.length,
		conflicts,
		positions,
		duos: rows.filter((r) => r.pair).length,
		known: rows.filter((r) => r.lane).length,
		excluded: Object.fromEntries(
			[
				...group(
					rows.filter((r) => r.reason),
					(r) => r.reason,
				),
			].map(([k, v]) => [k, v.length]),
		),
		contexts: contexts.sort((a, b) => b.n - a.n || a.key.localeCompare(b.key)),
	};
}
