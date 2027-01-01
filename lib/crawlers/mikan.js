const fs = require('fs-extra');
const path = require('path');
const ora = require('ora');

const { fetch, matchBangumi } = require('../utils.js');

const regex = /bgm.tv\/subject\/(\d+)/;

async function getIdMap() {
    const spinner = ora('Fetching mikan ID Map').start();
    const api = 'https://cdn.jsdelivr.net/gh/bangumi-data/helper@master/lib/crawlers/dicts/mikan.json';
    const remote = await fetch(api).then((res) => (res.ok ? res.json() : {})).catch(() => ({}));
    const idMapFile = path.resolve(__dirname, './dicts/mikan.json');
    const local = await fs.readJSON(idMapFile).catch(() => ({}));
    spinner.stop();
    return { ...local.ID_MAP, ...remote.ID_MAP };
}

async function saveIdMap(ID_MAP) {
    const outputFile = path.resolve(__dirname, './dicts/mikan.json');
    await fs.outputJson(outputFile, { ID_MAP }, { spaces: 2 });
}

async function correctId(id) {
    const data = await fetch(`https://mikanani.me/api/v1/bangumi/${id}`)
        .then((res) => res.json());
    return regex.exec(data.bangumiUrl)[1];
}

async function getSeason(page, year, season) {
    const data = await fetch(`https://mikanani.me/api/v1/bangumi?year=${year}&season=${season}&page=${page}`)
        .then((res) => res.json());
    const items = data.items
        .filter((item) => item.updatedAt)
        .map((item) => ({
            id: String(item.id),
            title: item.titleOriginal,
            titleTranslate: { "zh-Hans": [item.title] },
        }));
    if (data.hasMore) {
        await delay(500);
        return items.concat(await getSeason(page + 1, year, season));
    }
    return items;
}

exports.getAll = async function getAll() {
    const seasonList = [];
    const seasons = ["winter", "spring", "summer", "autumn"];
    for (let year = new Date().getUTCFullYear(); year >= 2014; year--) {
      seasonList.push(...seasons.map((season) => ({ year, season })));
    }
    seasonList.push({ year: 2013, season: "autumn" });
    const items = await seasonList.reduce(
      (sequence, item) =>
        sequence.then(async (acc) => {
            const spinner = ora(`Crawling ${item.year}-${item.season}`).start();
            const items = await getSeason(1, item.year, item.season);
            spinner.stop();
            return acc.concat(items);
        }), Promise.resolve([]));

    const ID_MAP = await getIdMap();
    await items.reduce((sequence, item, idx) => sequence.then(async () => {
        const spinner = ora(`[${idx}/${items.length}]Correcting ID of ${item.id}`).start();
        try {
            const bangumiId = ID_MAP[item.id] || (await correctId(item.id));
            Object.assign(item, { bangumiId });
            ID_MAP[item.id] = bangumiId;
        } catch (err) {
            console.log(err);
        }
        spinner.stop();
    }), Promise.resolve());

    // save ID_MAP
    await saveIdMap(ID_MAP);

    return items;
};

exports.matchBangumi = async (input, items) => matchBangumi(input, { items });
