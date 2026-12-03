// Builds the home page: src/page/index.html keeps today's content as a backup, with marker pairs
// (<!-- db:NAME --> ... <!-- /db:NAME -->) around the blocks that come from the database.
// A block with data from the database replaces what is between its markers; a block with no data,
// or any database failure, leaves the backup in place, so the page always works.
import { blockHasData, renderBlocks } from './blocks.js';

const MARKED_BLOCK = /<!-- db:([a-z-]+) -->([\s\S]*?)<!-- \/db:\1 -->/g;

export function createPageRenderer({ html, content }) {
  return {
    async render() {
      let loaded;
      try {
        loaded = await content.load();
      } catch (error) {
        // Name only: messages can carry connection details.
        console.error('Page content failed:', error?.name ?? 'Error');
        return html;
      }

      // A replacer function, so "$&" and friends in database text are not interpreted.
      return html.replace(MARKED_BLOCK, (whole, name) => {
        const render = renderBlocks[name];
        if (!render || !blockHasData(name, loaded)) return whole;
        try {
          return `<!-- db:${name} -->\n${render(loaded)}\n<!-- /db:${name} -->`;
        } catch (error) {
          // One bad row must not take the page down: this block keeps its backup.
          console.error(`Page block ${name} failed:`, error?.name ?? 'Error');
          return whole;
        }
      });
    },
  };
}
