import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import { notificationInboxSnapshotSchema } from "../src/shared/contracts";
import { createCodingEditGateway, createTestBaseDir } from "../test-helpers/coordinator-fixtures";

test("notification inbox read and dismiss state is durable", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Original\n", "utf8");
  const firstService = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: createCodingEditGateway("# Notification Approval Test\n")
  });

  try {
    const created = await firstService.createRun({
      workflowTemplateId: "self-development",
      goal: "Create an approval notification.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    const notificationId = `approval:${created.approvals[0].id}`;
    const readInbox = firstService.markNotificationRead(notificationId);
    notificationInboxSnapshotSchema.parse(readInbox);
    const approvalNotification = readInbox.notifications.find((notification) => notification.id === notificationId);
    assert.ok(approvalNotification);
    assert.equal(approvalNotification.status, "read");
    assert.match(approvalNotification.title, /^Approval required: /);
    assert.doesNotMatch(approvalNotification.title, /requires-approval/);
    assert.equal(readInbox.unreadCount, readInbox.notifications.filter((notification) => notification.status === "unread").length);
    firstService.close();

    const secondService = await createHarnessService(baseDir);
    try {
      const persistedReadInbox = secondService.getNotificationInbox();
      assert.ok(
        persistedReadInbox.notifications.some((notification) => notification.id === notificationId && notification.status === "read")
      );

      const dismissedInbox = secondService.dismissNotification(notificationId);
      notificationInboxSnapshotSchema.parse(dismissedInbox);
      assert.equal(dismissedInbox.notifications.some((notification) => notification.id === notificationId), false);
      assert.ok(dismissedInbox.dismissedCount > 0);
    } finally {
      secondService.close();
    }
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
