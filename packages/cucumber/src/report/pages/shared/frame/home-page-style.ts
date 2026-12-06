import projectHome from '../../project/project-home.css';
import projectHomeTokens from '../../project/project-home-tokens.css';
import { RAIL_STYLE } from '../rail/rail-style';

/**
 * The style of the home pages, a project's and the server's: the report's editorial style, its tokens
 * copied here because these pages carry no part of the report.
 */
export const HOME_PAGE_STYLE = `${projectHomeTokens}${RAIL_STYLE}${projectHome}`;
