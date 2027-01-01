const ora = require('ora');
const fs = require('fs-extra');

const { fetch, matchBangumi } = require('../utils.js');

async function fetchData(year, quarter) {
    return await fetch(`https://share.dmhy.org/json/${year}Q${quarter}.json`)
        .then((res) => res.json())
        .then((data) => {
            return Object.values(data).flatMap((entries) => entries.map(({ kw, name }) => ({
                id: decodeURIComponent(kw),
                title: name
            })));
        })
        .catch((e)=>{
            return [];
        });
}

exports.getAll = async function getAll(input) {
  const conditions = (() => {
    const results = [];
    for (let year = new Date().getUTCFullYear(); year >= 2019; year--) {
      for (let quarter = 1; quarter <= 4; quarter++) {
        results.push({ year, quarter });
      }
    }
    return results;
  })();
  const items = await conditions.reduce(
    (sequence, condition) =>
      sequence.then(async (results) => {
        const spinner = ora(`Crawling ${condition.year}Q${condition.quarter}`).start();
        const data = await fetchData(condition.year, condition.quarter);
        spinner.stop();

        return results.concat(data);
      }),
    Promise.resolve([]),
  );
  return items;

  /*
    // copy acgnx to dmhy directly
    const files = await walk(input, (item) => /\d\d\.json$/.test(item));
    const existingBangumi = await Promise.all(files.map(async file => {
        const result = await fs.readJson(file, 'utf-8');
        return { file, result };
    }));

    await Promise.all(existingBangumi.map(async ({ file, result }) => {
        let changed = false;
        result.forEach((item) => {
            const acgnx = item.sites.find((site) => site.site === 'acgnx');
            const hasDmhy = item.sites.some((site) => site.site === 'dmhy');
            if (acgnx && !hasDmhy) {
                item.sites.push({ site: 'dmhy', id: acgnx.id });
                changed = true;
            }
        });

        if (changed) {
            await fs.outputJson(file, result, { spaces: 2 });
        }
    }));

    return [];
    */
};

exports.matchBangumi = async (input, items) => {
    return matchBangumi(input, { items });
}
