import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const server = new Server(
  {
    name: "time-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// List available tools
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "get_current_time",
      description: "Get the current date and time",
      inputSchema: {
        type: "object" as const,
        properties: {
          timezone: {
            type: "string",
            description: "IANA timezone (e.g., America/New_York, Europe/London, Asia/Tokyo). Defaults to system timezone.",
          },
          format: {
            type: "string",
            enum: ["iso", "human", "unix", "date", "time"],
            description: "Output format: iso (ISO 8601), human (readable), unix (timestamp), date (date only), time (time only)",
          },
        },
      },
    },
    {
      name: "convert_timezone",
      description: "Convert a time from one timezone to another",
      inputSchema: {
        type: "object" as const,
        properties: {
          time: {
            type: "string",
            description: "Time to convert (ISO 8601 format or natural like '2024-01-15 14:30')",
          },
          from_timezone: {
            type: "string",
            description: "Source IANA timezone (e.g., America/New_York)",
          },
          to_timezone: {
            type: "string",
            description: "Target IANA timezone (e.g., Europe/London)",
          },
        },
        required: ["time", "from_timezone", "to_timezone"],
      },
    },
    {
      name: "time_difference",
      description: "Calculate the difference between two times or until a target time",
      inputSchema: {
        type: "object" as const,
        properties: {
          from_time: {
            type: "string",
            description: "Start time (ISO 8601 or 'now')",
          },
          to_time: {
            type: "string",
            description: "End time (ISO 8601 format)",
          },
        },
        required: ["to_time"],
      },
    },
    {
      name: "list_timezones",
      description: "List common IANA timezone identifiers",
      inputSchema: {
        type: "object" as const,
        properties: {
          region: {
            type: "string",
            enum: ["america", "europe", "asia", "pacific", "all"],
            description: "Filter by region (default: all)",
          },
        },
      },
    },
  ],
}));

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case "get_current_time": {
        const timezone = (args?.timezone as string) || undefined;
        const format = (args?.format as string) || "iso";
        const now = new Date();

        let result: string;
        const options: Intl.DateTimeFormatOptions = {
          timeZone: timezone,
        };

        switch (format) {
          case "unix":
            result = String(Math.floor(now.getTime() / 1000));
            break;
          case "human":
            result = now.toLocaleString("en-US", {
              ...options,
              weekday: "long",
              year: "numeric",
              month: "long",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
              timeZoneName: "short",
            });
            break;
          case "date":
            result = now.toLocaleDateString("en-US", {
              ...options,
              weekday: "long",
              year: "numeric",
              month: "long",
              day: "numeric",
            });
            break;
          case "time":
            result = now.toLocaleTimeString("en-US", {
              ...options,
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
              timeZoneName: "short",
            });
            break;
          default:
            if (timezone) {
              result = now.toLocaleString("sv-SE", {
                ...options,
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              }).replace(" ", "T") + getTimezoneOffset(now, timezone);
            } else {
              result = now.toISOString();
            }
        }

        return { content: [{ type: "text", text: result }] };
      }

      case "convert_timezone": {
        const timeStr = args?.time as string;
        const fromTz = args?.from_timezone as string;
        const toTz = args?.to_timezone as string;

        // Parse the input time in the source timezone
        const date = new Date(timeStr);

        const fromFormatted = date.toLocaleString("en-US", {
          timeZone: fromTz,
          weekday: "short",
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          timeZoneName: "short",
        });

        const toFormatted = date.toLocaleString("en-US", {
          timeZone: toTz,
          weekday: "short",
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          timeZoneName: "short",
        });

        return {
          content: [{
            type: "text",
            text: `${fromTz}: ${fromFormatted}\n${toTz}: ${toFormatted}`,
          }],
        };
      }

      case "time_difference": {
        const fromStr = args?.from_time as string | undefined;
        const toStr = args?.to_time as string;

        const from = fromStr && fromStr !== "now" ? new Date(fromStr) : new Date();
        const to = new Date(toStr);

        const diffMs = to.getTime() - from.getTime();
        const isPast = diffMs < 0;
        const absDiff = Math.abs(diffMs);

        const seconds = Math.floor(absDiff / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);

        const parts: string[] = [];
        if (days > 0) parts.push(`${days} day${days !== 1 ? "s" : ""}`);
        if (hours % 24 > 0) parts.push(`${hours % 24} hour${hours % 24 !== 1 ? "s" : ""}`);
        if (minutes % 60 > 0) parts.push(`${minutes % 60} minute${minutes % 60 !== 1 ? "s" : ""}`);
        if (seconds % 60 > 0 && days === 0) parts.push(`${seconds % 60} second${seconds % 60 !== 1 ? "s" : ""}`);

        const humanDiff = parts.length > 0 ? parts.join(", ") : "0 seconds";
        const direction = isPast ? "ago" : "from now";

        return {
          content: [{
            type: "text",
            text: `${humanDiff} ${direction}\n\nFrom: ${from.toISOString()}\nTo: ${to.toISOString()}\nDifference: ${diffMs}ms`,
          }],
        };
      }

      case "list_timezones": {
        const region = (args?.region as string) || "all";

        const timezones: Record<string, string[]> = {
          america: [
            "America/New_York",
            "America/Chicago",
            "America/Denver",
            "America/Los_Angeles",
            "America/Toronto",
            "America/Vancouver",
            "America/Mexico_City",
            "America/Sao_Paulo",
          ],
          europe: [
            "Europe/London",
            "Europe/Paris",
            "Europe/Berlin",
            "Europe/Rome",
            "Europe/Madrid",
            "Europe/Amsterdam",
            "Europe/Moscow",
          ],
          asia: [
            "Asia/Tokyo",
            "Asia/Shanghai",
            "Asia/Hong_Kong",
            "Asia/Singapore",
            "Asia/Seoul",
            "Asia/Dubai",
            "Asia/Kolkata",
          ],
          pacific: [
            "Pacific/Auckland",
            "Pacific/Sydney",
            "Australia/Melbourne",
            "Pacific/Honolulu",
          ],
        };

        let result: string[];
        if (region === "all") {
          result = Object.values(timezones).flat();
        } else {
          result = timezones[region] || [];
        }

        return {
          content: [{
            type: "text",
            text: result.join("\n"),
          }],
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      content: [{ type: "text", text: `Error: ${message}` }],
      isError: true,
    };
  }
});

function getTimezoneOffset(date: Date, timezone: string): string {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    timeZoneName: "longOffset",
  });
  const parts = formatter.formatToParts(date);
  const tzPart = parts.find((p) => p.type === "timeZoneName");
  if (tzPart) {
    // Extract offset from "GMT+05:30" format
    const match = tzPart.value.match(/GMT([+-]\d{2}:\d{2})/);
    if (match) return match[1];
  }
  return "Z";
}

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Time MCP server running on stdio");
}

main().catch(console.error);
