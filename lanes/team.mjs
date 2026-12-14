import { classify, group } from "./core.mjs";
const valid = (id) => Number.isSafeInteger(id) && id > 0 && id < 4294967295;
function frequent(list, key) {
	const counts = [...group(list, key)].sort(
		(a, b) => b[1].length - a[1].length,
	);
	return counts[0];
}
export function team(rows, year, zone, account) {
	const date = new Intl.DateTimeFormat("sv-SE", {
		timeZone: zone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	});
	const all = [],
		parties = [],
		labels = new Map();
	let total = 0,
		eligible = 0,
		withParty = 0,
		complete = 0;
	for (const [id, items] of group(rows, (m) => m.id)) {
		const m = items[0];
		if (
			!validMatch(id) ||
			items.some((x) => JSON.stringify(x) !== JSON.stringify(m)) ||
			!Number.isSafeInteger(m.startDateTime)
		)
			continue;
		const day = date.format(m.startDateTime * 1000);
		if (!day.startsWith(year + "-")) continue;
		total++;
		const result = classify(m);
		if (["owner", "mode", "roster"].includes(result.reason)) continue;
		const self = m.players.find((p) => p.playerSlot === m.me[0].playerSlot);
		if (self.steamAccountId !== account) continue;
		eligible++;
		const counts = group(m.players, (p) => p.steamAccountId);
		const visible = m.players.filter(
			(p) =>
				valid(p.steamAccountId) && counts.get(p.steamAccountId).length === 1,
		);
		if (visible.length === 10) complete++;
		if (!visible.includes(self)) continue;
		const party = m.players.filter(
			(p) =>
				Number.isSafeInteger(self.partyId) &&
				self.partyId >= 0 &&
				p.partyId === self.partyId,
		);
		const shared =
			party.length >= 2 && party.every((p) => p.isRadiant === self.isRadiant);
		if (shared) withParty++;
		if (shared && party.every((p) => visible.includes(p)))
			parties.push({
				key: party
					.filter((p) => p !== self)
					.map((p) => p.steamAccountId)
					.sort((a, b) => a - b)
					.join(","),
				day,
				win: result.game,
			});
		for (const p of visible) {
			if (p === self) continue;
			const ally = p.isRadiant === self.isRadiant;
			if (
				ally &&
				p.steamAccount?.name?.trim() &&
				(!labels.has(p.steamAccountId) ||
					labels.get(p.steamAccountId).t < m.startDateTime)
			)
				labels.set(p.steamAccountId, {
					name: p.steamAccount.name.trim(),
					t: m.startDateTime,
				});
			all.push({
				id: p.steamAccountId,
				ally,
				party: shared && party.includes(p),
				day,
				t: m.startDateTime,
				seconds: m.durationSeconds,
				game: result.game,
				lane: ally && p.heroId === result.partner ? result.lane : null,
				pair: [self.heroId, p.heroId].join(","),
				mode: m.gameMode,
			});
		}
	}
	all.sort((a, b) => a.t - b.t);
	const allies = all.filter((p) => p.ally);
	const sideChanges = [];
	const friends = [];
	for (const [id, list] of group(all, (r) => r.id)) {
		const together = list.filter((r) => r.ally);
		if (!together.length) continue;
		for (let i = 1; i < list.length; i++)
			if (list[i].ally !== list[i - 1].ally)
				sideChanges.push({
					prev: list[i - 1],
					next: list[i],
					gap: list[i].t - list[i - 1].t,
				});
		const lanes = together.filter((r) => r.lane);
		const lost = lanes.filter((r) => r.lane === "L" && r.game);
		const timed = together.filter(
			(r) => Number.isInteger(r.seconds) && r.seconds > 0,
		);
		friends.push({
			id,
			n: together.length,
			days: new Set(together.map((r) => r.day)).size,
			party: together.filter((r) => r.party).length,
			w: together.filter((r) => r.game === "W").length,
			decided: together.filter((r) => r.game).length,
			seconds: timed.reduce((n, r) => n + r.seconds, 0),
			timed: timed.length,
			lanes: lanes.length,
			laneWins: lanes.filter((r) => r.lane === "W").length,
			lost: lost.length,
			recovered: lost.filter((r) => r.game === "W").length,
			combo: frequent(together, (r) => r.pair),
			peak: frequent(together, (r) => r.day),
		});
	}
	friends.sort((a, b) => b.n - a.n || b.days - a.days || a.id - b.id);
	const months = [...group(allies, (r) => r.day.slice(0, 7))].map(
		([month, rows]) => {
			const [, top] = frequent(rows, (r) => r.id);
			return {
				month,
				ids: [...group(rows, (r) => r.id)]
					.filter(([, v]) => v.length === top.length)
					.map(([id]) => id),
				n: top.length,
			};
		},
	);
	const trio = frequent(
		parties.filter((r) => r.key.split(",").length === 2),
		(r) => r.key,
	);
	return {
		total,
		eligible,
		complete,
		withParty,
		friends,
		months,
		trio,
		sideChanges: sideChanges.sort((a, b) => a.gap - b.gap),
		labels,
	};
}
function validMatch(id) {
	return Number.isSafeInteger(id) && id > 0;
}
const esc = (x) =>
	String(x)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
export function teamReport(a, heroes, { year, zone, reason }) {
	const name = (id) => esc(a.labels.get(+id)?.name || "Игрок без ника");
	const date = (day) =>
		new Date(day + "T12:00:00Z").toLocaleDateString("ru", {
			month: "long",
			day: "numeric",
			timeZone: "UTC",
		});
	const duo = (key) =>
		key
			.split(",")
			.map((k) => esc(heroes[k] || "Герой без имени"))
			.join(" + ");
	const f = a.friends[0];
	const cards = [];
	const card = (title, h, body) =>
		cards.push(
			`<article><label>${title}</label><h2>${h}</h2><p>${body}</p></article>`,
		);
	if (f?.n >= 2) {
		card(
			"01 / На одной волне",
			name(f.id),
			`Матчей вместе — <b>${f.n}</b>. В одной пати — ${f.party}. Дней с общими играми — ${f.days}.<br>Время в игре за ${f.timed} матчей — <b>${Math.floor(f.seconds / 3600)} ч ${Math.floor((f.seconds % 3600) / 60)} мин</b>.`,
		);
		if (f.lost >= 5)
			card(
				"02 / Трон ещё стоит",
				f.recovered + " из " + f.lost,
				`Столько матчей вы с ${name(f.id)} выиграли после поражения на общей линии. Всего исходов линии 2×2 вместе — ${f.lanes}.`,
			);
		if (f.peak[1].length >= 3)
			card(
				"03 / «Последняя, и спать»",
				date(f.peak[0]),
				`В этот день вы с ${name(f.id)} начали <b>${f.peak[1].length}</b> матчей. Число побед — ${f.peak[1].filter((r) => r.game === "W").length}.`,
			);
		if (f.combo[1].length >= 2)
			card(
				"04 / Ваши сигнатурки",
				duo(f.combo[0]),
				`Сначала твой герой, затем герой ${name(f.id)}. Этой связкой вы сыграли <b>${f.combo[1].length}</b> раз в одной команде.`,
			);
	}
	if (a.trio?.[1].length >= 3)
		card(
			"05 / Третий не лишний",
			a.trio[0].split(",").map(name).join(" + "),
			`Вы втроём без других игроков в пати сыграли <b>${a.trio[1].length}</b> матчей. Побед — ${a.trio[1].filter((r) => r.win === "W").length}.`,
		);
	const s = a.sideChanges.find(
		(x) =>
			x.gap > 0 &&
			x.gap <= 7200 &&
			x.prev.ally &&
			x.prev.game === "L" &&
			x.next.game === "W",
	);
	if (s)
		card(
			"06 / По разные стороны",
			date(s.prev.day),
			`Вы с ${name(s.prev.id)} проиграли за одну команду. Через <b>${Math.round(s.gap / 60)} мин</b> после старта той игры вы начали матч друг против друга. На этот раз ты победил.`,
		);
	const best = a.friends
		.filter((p) => p.decided >= 20)
		.sort((a, b) => b.w * a.decided - a.w * b.decided);
	if (best.length >= 2)
		card(
			"07 / С кем чаще побеждал",
			name(best[0].id),
			`Побед — <b>${best[0].w} из ${best[0].decided}</b>. Сравнение по доле побед среди напарников с 20+ известными исходами. Режимы объединены.`,
		);
	const months = a.months.filter((m) => m.n >= 2);
	return `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'"><title>Свои · ${year}</title>
<style>*{box-sizing:border-box}body{background:#121118;color:#fcf9ff;font:16px/1.5 system-ui;max-width:980px;margin:auto;padding:36px 16px 70px;overflow-wrap:anywhere}h1{font-size:clamp(48px,8vw,90px);line-height:1;letter-spacing:-.06em;margin:28px 0}label{font:bold 13px monospace;text-transform:uppercase;letter-spacing:1px;color:#8cead8}h2{font-size:clamp(24px,4vw,36px);line-height:1.05;letter-spacing:-.03em}p{color:#d5cfe3}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,276px),1fr));gap:12px}article{padding:24px;border-radius:22px;background:#282333}article:first-child{background:#ddfb54;color:#121118}article:first-child *{color:inherit}article:nth-child(3n){background:#39224d}b,h2{color:#deff56}table{width:100%;border-collapse:collapse;font-size:clamp(12px,2vw,16px)}td,th{padding:11px 3px;text-align:right;border-bottom:1px solid #494052}td:first-child,th:first-child{text-align:left;width:39%}summary{cursor:pointer;color:#88edde}details{padding:14px 0;border-bottom:1px solid #423a50}</style>
<label>Дота / ${year} · Личный отчёт</label><h1>С кем ты делил<br>этот год?</h1>
<p>STRATZ · ${esc(zone)} · ${esc(reason)}.<br>Матчей 5×5 в анализе — <b>${a.eligible} из ${a.total}</b>. С общей пати — <b>${a.withParty}</b>.</p>
<section>${cards.join("") || "Пока мало повторных встреч."}</section>
<h2>Кто был рядом по месяцам</h2>
${months.map((m) => `<details><summary>${new Date(m.month + "-01T12:00Z").toLocaleDateString("ru", { month: "long", timeZone: "UTC" })} · ${m.ids.map(name).join(" / ")} · ${m.n}</summary>Больше всего игр в одной команде за месяц. При равенстве показаны все лидеры.</details>`).join("")}
<p>Месяцы без повторных встреч пропущены.</p>
<h2>Твоя компания</h2><table><tr><th>Напарник</th><th>Игр</th><th>Пати</th><th>Победы</th><th>Линия</th></tr>
${a.friends
	.filter((r) => r.n >= 2)
	.slice(0, 20)
	.map(
		(p) =>
			`<tr><td>${name(p.id)}</td><td>${p.n}</td><td>${p.party}</td><td>${p.w}/${p.decided}</td><td>${p.lanes ? p.laneWins + "/" + p.lanes : "—"}</td></tr>`,
	)
	.join("")}</table>
<p>До 20 игроков с повторными встречами. Победы и выигранные линии указаны из числа известных исходов. Ничья на линии не считается победой. Пати определяется по общей метке внутри конкретного матча. Пустая метка не доказывает игру в одиночку.</p>
<p>Матчей со всеми десятью распознанными аккаунтами — ${a.complete}. Смена сторон в разные игры обнаружена у ${new Set(a.sideChanges.map((r) => r.prev.id)).size} игроков. Никнеймы могут меняться. Данные неполные, выводы описывают только эту выборку. Отчёт содержит имена игроков — не публикуй его без их согласия.</p></html>`;
}
