const { fetch, delay, matchBangumi } = require('../utils.js');

const ENDPOINT = 'https://apis.justwatch.com/graphql';
const PAGE_SIZE = 50;
const REQUEST_DELAY_MS = 500;
const ID_REGEX = /disneyplus\.com\/(?:[a-z-]+\/)?(?:(?:series|movies)\/[^/]+\/|browse\/entity-)([^/?#]+)/i;

const QUERY = `
  query GetPopularTitles(
    $country: Country!
    $language: Language!
    $first: Int!
    $after: String
    $filter: TitleFilter
    $platform: Platform! = WEB
  ) {
    popularTitles(
      country: $country
      first: $first
      after: $after
      filter: $filter
    ) {
      pageInfo {
        endCursor
        hasNextPage
      }
      edges {
        node {
          id
          objectType
          content(country: $country, language: $language) {
            title
          }
          offers(country: $country, platform: $platform, filter: { packages: ["dnp"] }) {
            standardWebURL
            package {
              shortName
            }
          }
          ... on Show {
            seasons {
              content(country: $country, language: $language) {
                seasonNumber
              }
              offers(country: $country, platform: $platform, filter: { packages: ["dnp"] }) {
                standardWebURL
                package {
                  shortName
                }
              }
            }
          }
        }
      }
    }
  }
`;

function extractDisneyPlusId(offers) {
    if (!Array.isArray(offers)) {
        return null;
    }
    const dnpOffer = offers.find((o) => o && o.package && o.package.shortName === 'dnp' && o.standardWebURL);
    if (!dnpOffer) {
        return null;
    }
    const match = dnpOffer.standardWebURL.match(ID_REGEX);
    return match ? match[1] : null;
}

exports.multiSeason = true;

exports.getAll = async function getAll() {
    let after = null;
    let hasNextPage = true;
    const seenKeys = new Set();
    const results = [];

    while (hasNextPage) {
        const res = await fetch(ENDPOINT, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            },
            body: JSON.stringify({
                operationName: 'GetPopularTitles',
                variables: {
                    country: 'JP',
                    language: 'ja',
                    first: PAGE_SIZE,
                    after,
                    filter: {
                        packages: ['dnp'], // Disney+
                        genres: ['ani'], // Animation
                        productionCountries: ['JP'], // Japanese anime only
                        objectTypes: ['SHOW', 'MOVIE'],
                    },
                },
                query: QUERY,
            }),
        });

        if (!res.ok) {
            throw new Error(`HTTP ${res.status}: ${await res.text()}`);
        }

        const json = await res.json();
        if (json.errors) {
            throw new Error(`GraphQL Error: ${JSON.stringify(json.errors, null, 2)}`);
        }

        const connection = json.data.popularTitles;

        for (const edge of connection.edges) {
            const { node } = edge;
            const title = node.content && node.content.title ? node.content.title : '';
            const showId = extractDisneyPlusId(node.offers);

            if (node.objectType === 'SHOW' && Array.isArray(node.seasons) && node.seasons.length > 0) {
                const availableSeasons = node.seasons
                    .map((season) => {
                        const seasonNumber = season && season.content ? season.content.seasonNumber : null;
                        const seasonId = extractDisneyPlusId(season && season.offers);
                        return { seasonNumber, id: seasonId };
                    })
                    .filter((s) => s.id && s.seasonNumber != null)
                    .sort((a, b) => a.seasonNumber - b.seasonNumber);

                if (availableSeasons.length > 0) {
                    for (const season of availableSeasons) {
                        const key = `${season.id}:${season.seasonNumber}`;
                        if (!seenKeys.has(key)) {
                            seenKeys.add(key);
                            results.push({
                                title: '1' === String(season.seasonNumber) ? title : `${title} - Season ${season.seasonNumber}`,
                                id: season.id,
                            });
                        }
                    }
                    // eslint-disable-next-line no-continue
                    continue;
                }
            }

            if (showId && !seenKeys.has(showId)) {
                seenKeys.add(showId);
                results.push({
                    title,
                    id: showId,
                });
            }
        }

        hasNextPage = Boolean(connection.pageInfo && connection.pageInfo.hasNextPage);
        after = connection.pageInfo ? connection.pageInfo.endCursor : null;

        if (hasNextPage) {
            await delay(REQUEST_DELAY_MS);
        }
    }

    return results;
};

exports.matchBangumi = async (input, items) => matchBangumi(input, {
    items: items.map((item) => ({ site: 'disneyplus', title: item.title, id: item.id })),
});
