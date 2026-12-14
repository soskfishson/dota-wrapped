const esc = (x) =>
	String(x)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
const pct = (s) =>
	s.n
		? ((100 * s.w) / s.n).toLocaleString("ru", { maximumFractionDigits: 1 }) +
			"%"
		: "—";
const fraction = (s) => (s.n ? s.w + "/" + s.n + " · " + pct(s) : "—");
const roles = ["", "Керри", "Мид", "Тройка", "Четвёрка", "Пятёрка"];
function title(c) {
	const [mode, p, lane] = c.key.split("/");
	return (
		esc(mode) +
		" · " +
		roles[p] +
		" · " +
		(lane === "SAFE_LANE" ? "лёгкая" : "сложная")
	);
}
export function render(a, names, { year, zone, reason }) {
	const hero = (id) => esc(names[id] || "ID " + id);
	const pair = (k) => k.split(",").map(hero).join(" + ");
	const count = a.positions.reduce((s, p) => s + p.n, 0);
	const cards = [];
	for (const c of a.contexts) {
		for (const [field, label] of [
			["lane", "Сложнейшая пара · линия"],
			["game", "Сложнейшая пара · матч"],
			["enemy", "Соперник · линия"],
			["ally", "Союзник · линия"],
		]) {
			const g = c[field];
			if (!g.leaders.length) continue;
			cards.push(
				`<article><small>${label}</small><h3>${g.leaders.map((r) => pair(r.key) + " · " + r.w + "/" + r.n + (r.d ? " (ничьих: " + r.d + ")" : "")).join("<br>")}</h3>${title(c)}<br>${field === "ally" ? "Лучший" : "Низший"} процент побед из ${g.eligible} вариантов</article>`,
			);
		}
	}
	const max = Math.max(
		0,
		...a.contexts.flatMap((c) => c.pairs.map((p) => p.meetings)),
	);
	return `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
<title>Dota Wrapped · Линии ${year}</title>
<style>body{background:#121118;color:#faf8ff;max-width:900px;margin:auto;padding:28px 16px 70px;font:16px/1.5 system-ui}h1{font-size:clamp(38px,7vw,72px);line-height:1;letter-spacing:-.05em;margin:24px 0}h2{margin:40px 0 12px}h3{margin:8px 0;font-size:23px;line-height:1.2;color:#deff56}small{color:#8eecda;font:bold 13px monospace}p{color:#cbc6d7}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:10px}article{padding:18px;border-radius:16px;background:#24222e;font-size:14px}b{color:#deff56}table{width:100%;border-collapse:collapse;font-size:clamp(12px,2.4vw,16px)}td,th{text-align:right;padding:10px 3px;border-bottom:1px solid #393644}td:first-child,th:first-child{text-align:left;width:42%}summary{cursor:pointer;padding:14px 0}details{border-bottom:1px solid #393644}summary:hover{color:#deff56}</style>
<small>DOTA WRAPPED / STRATZ / ${year}</small><h1>Твой год на линии</h1>
<p>${esc(zone)} · ${esc(reason)}. Только доступная история STRATZ.</p>
<section><article>Матчей<h3>${a.total}</h3></article><article>С позицией<h3>${count}</h3></article><article>С исходом линии 2×2<h3>${a.known}</h3></article></section>
<h2>На какой позиции ты играл?</h2>
<table><tr><th>Позиция</th><th>Игр</th><th>Победы / исходы</th></tr>${a.positions.map((p) => `<tr><td>${p.position} · ${roles[p.position]}</td><td>${p.n}</td><td>${p.game.n >= 10 ? fraction(p.game) : p.game.w + "/" + p.game.n}</td></tr>`).join("")}</table>
<p>Здесь учитывается исход матча во всех поддержанных режимах. Без позиции или вне подходящих режимов — ${a.total - count}.</p>
<h2>Твой ночной кошмар</h2>
<p>${a.contexts.some((c) => c.lane.leaders.length) ? "Сравнение пар по исходу линии." : "Для сравнения пар по линии пока мало повторов."} Максимум встреч одной пары в одной группе — <b>${max}</b>. Нужно хотя бы два варианта по пять встреч с известным исходом. Одиночные соперники и союзники считаются отдельно. В карточках указаны победы из числа встреч. Ничьи на линии включены в число встреч. Ноль побед не обязательно означает все поражения.</p>
<section>${cards.join("")}</section>
<h2>Все пары · ${a.duos} матчей</h2>
<p>Победы / известные исходы. Ничья на линии входит в знаменатель. Группы разделены по режиму, позиции и типу линии. Стороны карты объединены после определения участников. Название режима — код STRATZ, без вывода о рейтинге.</p>
${a.contexts.map((c) => `<details><summary>${title(c)} · ${c.n}</summary><table><tr><th>Пара соперников</th><th>Линия</th><th>Матч</th></tr>${c.pairs.map((r) => `<tr><td>${pair(r.key)}</td><td>${fraction(r.lane)}</td><td>${fraction(r.game)}</td></tr>`).join("")}</table></details>`).join("")}
<h2>Что пропущено</h2><p>${
		Object.entries(a.excluded)
			.map(
				([k, n]) =>
					({
						mode: "Режим",
						owner: "Не определён игрок",
						position: "Нет позиции",
						roster: "Неполный состав",
						uncertain: "Неясная линия",
						mid: "Мид",
						shape: "Не 2×2",
					})[k] +
					" — " +
					n,
			)
			.join(" · ") || "Нет исключений"
	}. Конфликтов ID — ${a.conflicts}. Исход линии неизвестен в ${a.duos - a.known} из ${a.duos} встреч.</p>
<p>Метки STRATZ описывают расстановку. Они не гарантируют, что игроки не менялись линиями. Совпадения не доказывают, что герой стал причиной поражения.</p></html>`;
}
