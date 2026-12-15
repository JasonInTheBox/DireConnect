import "dotenv/config";
import { prisma } from "@direconnect/db";
import { runAdminCommand } from "./adminCommands.js";

async function main() {
  const result = await runAdminCommand(process.argv.slice(2), prisma);
  if (result.exitCode === 0) {
    console.log(result.output);
  } else {
    console.error(result.output);
  }
  await prisma.$disconnect();
  process.exit(result.exitCode);
}

main().catch(async (error) => {
  console.error("Admin CLI error:", error);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
