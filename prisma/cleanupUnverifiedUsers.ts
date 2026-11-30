import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const DEFAULT_OLDER_THAN_DAYS = 7;

function parseArgs() {
  const args = process.argv.slice(2);
  const confirm = args.includes("--confirm");
  const daysArg = args.find((arg) => arg.startsWith("--older-than-days="));
  const olderThanDays = daysArg
    ? Number(daysArg.split("=")[1])
    : DEFAULT_OLDER_THAN_DAYS;

  if (!Number.isInteger(olderThanDays) || olderThanDays < 0) {
    throw new Error("--older-than-days must be a whole number of days, e.g. --older-than-days=14");
  }

  return { confirm, olderThanDays };
}

async function main() {
  const { confirm, olderThanDays } = parseArgs();
  const createdBefore = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000);

  const unverified = await prisma.user.findMany({
    where: { emailVerifiedAt: null, createdAt: { lt: createdBefore } },
    select: {
      id: true,
      email: true,
      name: true,
      surname: true,
      createdAt: true,
      _count: {
        select: {
          tenants: true,
          sentCommunications: true,
          receivedCommunications: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const hasData = (user: (typeof unverified)[number]) =>
    user._count.tenants > 0 ||
    user._count.sentCommunications > 0 ||
    user._count.receivedCommunications > 0;

  const deletable = unverified.filter((user) => !hasData(user));
  const withData = unverified.filter(hasData);

  console.log(
    `Unconfirmed accounts created more than ${olderThanDays} day(s) ago: ${unverified.length}\n`
  );

  console.log(`Without tenant reports or messages (${deletable.length}) - will be deleted:`);
  console.table(
    deletable.map((user) => ({
      id: user.id,
      email: user.email,
      name: [user.name, user.surname].filter(Boolean).join(" "),
      createdAt: user.createdAt.toISOString().slice(0, 10),
    }))
  );

  if (withData.length > 0) {
    console.log(`\nWith tenant reports or messages (${withData.length}) - kept, review by hand:`);
    console.table(
      withData.map((user) => ({
        id: user.id,
        email: user.email,
        createdAt: user.createdAt.toISOString().slice(0, 10),
        tenants: user._count.tenants,
        messages: user._count.sentCommunications + user._count.receivedCommunications,
      }))
    );
  }

  if (!confirm) {
    console.log("\nDry run: nothing was deleted. Run again with --confirm to delete the first list.");
    return;
  }

  if (deletable.length === 0) {
    console.log("\nNothing to delete.");
    return;
  }

  const { count } = await prisma.user.deleteMany({
    where: {
      id: { in: deletable.map((user) => user.id) },
      emailVerifiedAt: null,
      tenants: { none: {} },
      sentCommunications: { none: {} },
      receivedCommunications: { none: {} },
    },
  });

  console.log(`\nDeleted ${count} account(s).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => await prisma.$disconnect());
