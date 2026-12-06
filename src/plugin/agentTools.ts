/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What an AI agent may do with the docs plugin: its commands, as tools.
 *
 * Declared once, in `agentTools.json`, and contributed to the reactor's
 * `AgentTools` point. The file is JSON so the Python half serves the same one
 * (`datalayer_docs/agent_tools.json`, kept equal by a test).
 *
 * @module plugin/agentTools
 */

import { defineAgentTools } from '@datalayer/reactor';
import bundle from './agentTools.json';

export const DOCS_AGENT_TOOLS = defineAgentTools(
  bundle as Parameters<typeof defineAgentTools>[0],
);
