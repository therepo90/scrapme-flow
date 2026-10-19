/** Elements of a flow XML file (see docs/FLOWS.md). */
export const FLOW_ELEMENT = {
  FLOW: 'flow',
  DESCRIPTION: 'description',
  TAG: 'tag',
  PARAM: 'param',
  STEP: 'step',
  INPUT: 'input',
  FIELD: 'field',
} as const;
export type FlowElement = (typeof FLOW_ELEMENT)[keyof typeof FLOW_ELEMENT];

/** Node types of the parsed XML (htmlparser2 / domhandler) that the parser looks at. */
export const XML_NODE_TYPE = { TAG: 'tag', TEXT: 'text', COMMENT: 'comment', CDATA: 'cdata', DIRECTIVE: 'directive' } as const;

/** The part of a parsed XML node the parser uses (structurally matches domhandler's nodes). */
export interface XmlNode {
  readonly type: string;
  readonly name?: string;
  readonly data?: string;
  readonly startIndex?: number | null;
  readonly attribs?: Record<string, string>;
  readonly children?: readonly XmlNode[];
}

/** File name suffix of flow definitions; the build copies these next to the compiled code. */
export const FLOW_FILE_SUFFIX = '.flow.xml';
