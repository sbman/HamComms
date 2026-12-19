import { createContext } from 'react';

/**
 * Set by layouts whose section keys switch the parts of a page (Style Guide
 * §6.2): the layout shows the page title, so a part's `PageHeader` only shows
 * its description.
 */
export const InsideSectionKeys = createContext(false);
