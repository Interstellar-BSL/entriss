import { OdooOperations } from "@/components/rack-centre/dashboard/odoo-operations";
import { BioStarStatusPanel } from "@/components/rack-centre/integrations/biostar-status-panel";
import { HidFingerprintLab } from "@/components/rack-centre/integrations/hid-fingerprint-lab";
import { KantechSimulationPanel } from "@/components/rack-centre/integrations/kantech-simulation-panel";
import {
  IntegrationDetailFrame,
  IntegrationRecordTable,
  IntegrationSummary,
} from "@/components/rack-centre/integrations/integration-frame";
import { OdooImportControl } from "@/components/rack-centre/integrations/odoo-import-control";
import { RackCentreStatusBadge } from "@/components/rack-centre/status-badge";
import { formatDisplayDateTime } from "@/lib/datetime/display";
import { identityStatusLabel } from "@/lib/rack-centre/identity";
import type { TenantContext } from "@/lib/tenant/tenant-context";
import { loadIntegrationsBoard } from "@/lib/rack-centre/integrations-board";
import {
  listBioStarSyncRows,
  listEmailActivity,
  listHidCaptureRows,
  listPremblyActivity,
} from "@/lib/rack-centre/integrations-detail";
import { loadKantechDesk } from "@/lib/rack-centre/kantech-simulation.service";
import {
  type IntegrationCardModel,
  type IntegrationKey,
} from "@/lib/rack-centre/integrations-board-model";

function stamp(value: string | null) {
  return formatDisplayDateTime(value) ?? "—";
}

function outcomeTone(status: string) {
  const value = status.toLowerCase();
  if (value === "verified" || value === "sent" || value === "delivered" || value === "succeeded" || value === "captured") {
    return "success" as const;
  }
  if (value === "failed" || value === "error") {
    return "danger" as const;
  }
  if (value === "pending" || value === "manual_review" || value === "manual review") {
    return "warning" as const;
  }
  return "neutral" as const;
}

function emailTypeLabel(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export async function IntegrationRecord({
  integration,
  ctx,
  canSync,
  canRead,
  canManageDevices,
}: {
  integration: IntegrationKey;
  ctx: TenantContext;
  canSync: boolean;
  canRead: boolean;
  canManageDevices: boolean;
}) {
  const board = await loadIntegrationsBoard(ctx, {
    includeOdooRuns: integration === "odoo",
  });
  const card = board.model.cards.find((item) => item.key === integration);
  if (!card) {
    return null;
  }

  if (integration === "odoo") {
    return <OdooRecord card={card} prepared={board.odoo} canSync={canSync} />;
  }
  if (integration === "prembly") {
    return <PremblyRecord card={card} organizationId={ctx.organizationId} />;
  }
  if (integration === "biostar") {
    return (
      <BioStarRecord
        card={card}
        organizationId={ctx.organizationId}
        canRead={canRead}
        canSync={canSync}
      />
    );
  }
  if (integration === "hid") {
    return (
      <HidRecord card={card} organizationId={ctx.organizationId} canManageDevices={canManageDevices} />
    );
  }
  if (integration === "kantech") {
    return <KantechRecord card={card} organizationId={ctx.organizationId} canSync={canSync} />;
  }
  return <EmailRecord card={card} organizationId={ctx.organizationId} />;
}

function OdooRecord({
  card,
  prepared,
  canSync,
}: {
  card: IntegrationCardModel;
  prepared: Awaited<ReturnType<typeof loadIntegrationsBoard>>["odoo"];
  canSync: boolean;
}) {
  return (
    <IntegrationDetailFrame card={card}>
      <OdooOperations
        view="sections"
        prepared={prepared}
        importControl={<OdooImportControl canSync={canSync} />}
        summary={
          <IntegrationSummary
            items={[
              ...card.details.slice(0, 4).map((line) => ({ label: line.label, value: line.value })),
              { label: "Successful", value: card.successful.toLocaleString("en-GB") },
              { label: "Failed", value: card.failed.toLocaleString("en-GB") },
              { label: "Pending", value: card.pending.toLocaleString("en-GB") },
              { label: "Last activity", value: card.lastActivity },
            ]}
          />
        }
      />
    </IntegrationDetailFrame>
  );
}

async function PremblyRecord({
  card,
  organizationId,
}: {
  card: IntegrationCardModel;
  organizationId: string;
}) {
  const rows = await listPremblyActivity(organizationId);
  return (
    <IntegrationDetailFrame card={card}>
      <IntegrationSummary
        items={[
          { label: "Status", value: card.badge },
          { label: "API key", value: card.details.find((line) => line.label === "API key")?.value ?? "—" },
          { label: "Successful", value: card.successful.toLocaleString("en-GB") },
          { label: "Failed", value: card.failed.toLocaleString("en-GB") },
          { label: "Pending", value: card.pending.toLocaleString("en-GB") },
          { label: "Last activity", value: card.lastActivity },
        ]}
      />
      <IntegrationRecordTable
        title="Recent verification activity"
        description="Latest stored outcomes for this workspace. Opening this page does not call Prembly."
        caption="Prembly verification activity"
        columns={["Checked", "Visitor", "Outcome", "Response"]}
        emptyTitle="No verification activity yet"
        emptyBody="Completed identity checks will appear here. Identity numbers are not stored."
        rows={rows.map((row) => ({
          id: row.id,
          cells: [
            stamp(row.checkedAt),
            row.visitorName,
            <RackCentreStatusBadge
              key={`${row.id}-status`}
              label={identityStatusLabel(row.status)}
              tone={outcomeTone(row.status)}
            />,
            row.responseCode && !/^\d{11}$/.test(row.responseCode) ? row.responseCode : "—",
          ],
        }))}
      />
    </IntegrationDetailFrame>
  );
}

async function BioStarRecord({
  card,
  organizationId,
  canRead,
  canSync,
}: {
  card: IntegrationCardModel;
  organizationId: string;
  canRead: boolean;
  canSync: boolean;
}) {
  const rows = await listBioStarSyncRows(organizationId);
  return (
    <IntegrationDetailFrame card={card}>
      <IntegrationSummary
        items={[
          { label: "Connection", value: card.badge },
          { label: "Last activity", value: card.lastActivity },
          { label: "Visitor sync succeeded", value: card.successful.toLocaleString("en-GB") },
          { label: "Visitor sync failed", value: card.failed.toLocaleString("en-GB") },
          { label: "Visitor sync pending", value: card.pending.toLocaleString("en-GB") },
          {
            label: "Fingerprint templates",
            value: "Not counted here",
          },
        ]}
      />
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Connection</h2>
            <p>
              Visitor synchronization is separate from fingerprint-template enrollment. A stored
              Connected result older than one hour is not shown as Connected.
            </p>
          </div>
        </div>
        {canRead ? (
          <BioStarStatusPanel canTest={canSync} />
        ) : (
          <p className="notice" role="status">
            Connection details require integration read access.
          </p>
        )}
      </section>
      <IntegrationRecordTable
        title="Visitor synchronization"
        description="Latest stored visitor sync results. BioStar user ids and card numbers are not shown."
        caption="BioStar visitor synchronization"
        columns={["Visitor", "Access", "Result", "Last synced"]}
        emptyTitle="No visitor synchronization yet"
        emptyBody="Successful visitor syncs will appear here after BioStar accepts them."
        rows={rows.map((row) => ({
          id: row.id,
          cells: [
            row.visitorName,
            row.access,
            <RackCentreStatusBadge key={`${row.id}-result`} label={row.result} tone={outcomeTone(row.result)} />,
            stamp(row.syncedAt),
          ],
        }))}
      />
    </IntegrationDetailFrame>
  );
}

async function HidRecord({
  card,
  organizationId,
  canManageDevices,
}: {
  card: IntegrationCardModel;
  organizationId: string;
  canManageDevices: boolean;
}) {
  const rows = await listHidCaptureRows(organizationId);
  const client = card.details.find((line) => line.label === "HID Authentication Device Client");
  const capture = card.details.find((line) => line.label === "DigitalPersona fingerprint capture");
  const manager = card.details.find((line) => line.label === "HID Biometric Manager");
  return (
    <IntegrationDetailFrame card={card}>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>HID Authentication Device Client</h2>
            <p>Local client and reader availability on this workstation.</p>
          </div>
          <RackCentreStatusBadge label="Not checked" tone="neutral" />
        </div>
        <p>{client?.value}</p>
      </section>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>DigitalPersona 4500</h2>
            <p>{capture?.value}</p>
          </div>
          <RackCentreStatusBadge label={card.badge} tone={card.readiness === "not_configured" ? "neutral" : "info"} />
        </div>
        {canManageDevices ? (
          <HidFingerprintLab />
        ) : (
          <p className="notice" role="status">
            The fingerprint lab requires integration access.
          </p>
        )}
      </section>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>HID Biometric Manager</h2>
            <p>Enrollment and matching are reported only when this workspace has evidence.</p>
          </div>
          <RackCentreStatusBadge label="Not configured" tone="neutral" />
        </div>
        <p>{manager?.value}</p>
      </section>
      <IntegrationRecordTable
        title="Capture activity"
        description="Stored capture outcomes. Samples are not kept, and a capture is not an enrollment."
        caption="DigitalPersona capture activity"
        columns={["Visitor", "Outcome", "Captured"]}
        emptyTitle="No capture activity yet"
        emptyBody="Use the fingerprint lab on this PC to capture a test sample. The sample is discarded in the browser."
        rows={rows.map((row) => ({
          id: row.id,
          cells: [
            row.visitorName,
            <RackCentreStatusBadge key={`${row.id}-outcome`} label={row.outcome} tone={outcomeTone(row.outcome)} />,
            stamp(row.capturedAt),
          ],
        }))}
      />
    </IntegrationDetailFrame>
  );
}

async function KantechRecord({
  card,
  organizationId,
  canSync,
}: {
  card: IntegrationCardModel;
  organizationId: string;
  canSync: boolean;
}) {
  const desk = await loadKantechDesk(organizationId);
  return (
    <IntegrationDetailFrame card={card}>
      <IntegrationSummary
        items={[
          { label: "Status", value: "Simulated" },
          { label: "Environment", value: "Not supplied" },
          { label: "Simulated provisioning", value: desk.provisioned.toLocaleString("en-GB") },
          { label: "Simulated revocation", value: desk.revoked.toLocaleString("en-GB") },
          { label: "Simulated active", value: desk.active.toLocaleString("en-GB") },
          { label: "Last simulation activity", value: stamp(desk.lastActivity) },
        ]}
      />
      <KantechSimulationPanel desk={desk} canSync={canSync} />
    </IntegrationDetailFrame>
  );
}

async function EmailRecord({
  card,
  organizationId,
}: {
  card: IntegrationCardModel;
  organizationId: string;
}) {
  const rows = await listEmailActivity(organizationId);
  return (
    <IntegrationDetailFrame card={card}>
      <IntegrationSummary
        items={card.details
          .filter((line) => line.label !== "Other delivery statuses")
          .map((line) => ({ label: line.label, value: line.value }))
          .concat([
            { label: "Successful", value: card.successful.toLocaleString("en-GB") },
            { label: "Failed", value: card.failed.toLocaleString("en-GB") },
            { label: "Pending", value: card.pending.toLocaleString("en-GB") },
            { label: "Last activity", value: card.lastActivity },
          ])}
      />
      <IntegrationRecordTable
        title="Delivery history"
        description="Latest delivery records for this workspace. Message contents and credentials are not shown."
        caption="Email delivery history"
        columns={["When", "Type", "Status"]}
        emptyTitle="No delivery activity yet"
        emptyBody="Invitation and arrival messages will appear here after Entriss attempts to send them."
        rows={rows.map((row) => ({
          id: row.id,
          cells: [
            stamp(row.occurredAt),
            emailTypeLabel(row.emailType),
            <RackCentreStatusBadge
              key={`${row.id}-status`}
              label={emailTypeLabel(row.status)}
              tone={outcomeTone(row.status)}
            />,
          ],
        }))}
      />
    </IntegrationDetailFrame>
  );
}
