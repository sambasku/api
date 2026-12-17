import { describe, expect, it, vi } from "vitest";
import { CommunityUseCases } from "../application/community.use-cases";

function build(notify: ReturnType<typeof vi.fn>) {
  const repo = {
    countOpenByUser: vi.fn().mockResolvedValue(0),
    findCategory: vi.fn().mockResolvedValue({ id: "CAT1" }),
    listCategories: vi.fn().mockResolvedValue([{ id: "CAT1" }]),
    insertProposal: vi.fn().mockResolvedValue("P1"),
    findProposal: vi.fn().mockResolvedValue({ id: "P1", status: "pending" }),
  };
  const uc = new CommunityUseCases(
    repo as never,
    { safe: vi.fn() } as never,
    undefined,
    { notify } as never,
  );
  return uc;
}

const input = { name: "Komunitas Baca", description: "Komunitas pembaca buku Sambas" };

describe("CommunityUseCases.submitProposal - kabar grup WA", () => {
  it("pengguna biasa: kirim kabar grup", async () => {
    const notify = vi.fn().mockResolvedValue(undefined);
    await build(notify).submitProposal("USER1", input, ["user"]);
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        jenis: "Komunitas",
        name: "Komunitas Baca",
        eventKey: "community_proposal_submitted",
      }),
    );
  });

  it('gagal kirim tidak membatalkan usulan', async () => {
    const notify = vi.fn().mockRejectedValue(new Error('wa down'));
    await expect(build(notify).submitProposal('USER1', input, ['user'])).resolves.toMatchObject({ id: 'P1' });
  });
});
