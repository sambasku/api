import { describe, expect, it, vi } from "vitest";
import { KreatorUseCases } from "../../application/kreator.use-cases";

function build(notify: ReturnType<typeof vi.fn>) {
  const repo = {
    findKreatorBySlug: vi.fn().mockResolvedValue({ id: "K1", displayName: "Bang Ali" }),
    findApprovedClaimant: vi.fn().mockResolvedValue(null),
    findPendingClaim: vi.fn().mockResolvedValue(null),
    insertClaim: vi.fn().mockResolvedValue({ id: "C1" }),
  };
  return new KreatorUseCases(repo as never, {} as never, { notify } as never);
}

describe("KreatorUseCases.submitClaim - kabar grup WA", () => {
  it("kirim kabar grup; gagal kirim tidak membatalkan klaim", async () => {
    const notify = vi.fn().mockRejectedValue(new Error("wa down"));
    const res = await build(notify).submitClaim("USER1", "bang-ali", "bukti");
    expect(res).toEqual({ id: "C1" });
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        jenis: "Klaim profil kreator",
        name: "Bang Ali",
        eventKey: "kreator_claim_submitted",
      }),
    );
  });
});
