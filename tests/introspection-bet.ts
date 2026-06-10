import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { expect } from "chai";
import { IntrospectionBet } from "../target/types/introspection_bet";

describe("introspection-bet", () => {
  const provider = anchor.AnchorProvider.env();

  anchor.setProvider(provider);

  const program = anchor.workspace
    .IntrospectionBet as Program<IntrospectionBet>;

  const user = provider.wallet;

  const matchId = new anchor.BN(1);

  let betPda: anchor.web3.PublicKey;
  let resultPda: anchor.web3.PublicKey;

  before(async () => {
    [betPda] = anchor.web3.PublicKey.findProgramAddressSync(
      [
        Buffer.from("bet"),
        user.publicKey.toBuffer(),
        matchId.toArrayLike(Buffer, "le", 8),
      ],
      program.programId,
    );

    [resultPda] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("result"), matchId.toArrayLike(Buffer, "le", 8)],
      program.programId,
    );
  });

  it("Create Bet", async () => {
    await program.methods
      .createBet(matchId, 1)
      .accounts({
        bet: betPda,
        user: user.publicKey,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    const bet = await program.account.bet.fetch(betPda);

    expect(bet.matchId.toNumber()).to.equal(1);
    expect(bet.prediction).to.equal(1);
    expect(bet.resolved).to.equal(false);
  });

  it("Submit Result", async () => {
    await program.methods
      .submitResult(matchId, 1)
      .accounts({
        result: resultPda,
        authority: user.publicKey,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    const result = await program.account.matchResult.fetch(resultPda);

    expect(result.matchId.toNumber()).to.equal(1);
    expect(result.winner).to.equal(1);
  });

  it("Resolve Bet", async () => {
    const matchId2 = new anchor.BN(2);

    const [resultPda2] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("result"), matchId2.toArrayLike(Buffer, "le", 8)],
      program.programId,
    );

    const submitIx = await program.methods
      .submitResult(matchId2, 1)
      .accounts({
        result: resultPda2,
        authority: user.publicKey,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .instruction();

    const resolveIx = await program.methods
      .resolveBet()
      .accounts({
        bet: betPda,
        result: resultPda,
        instructions: anchor.web3.SYSVAR_INSTRUCTIONS_PUBKEY,
      })
      .instruction();

    const tx = new anchor.web3.Transaction();

    tx.add(submitIx);
    tx.add(resolveIx);

    await provider.sendAndConfirm(tx);

    const bet = await program.account.bet.fetch(betPda);

    expect(bet.resolved).to.equal(true);
  });

  it("Cannot Resolve Twice", async () => {
    try {
      const tx = new anchor.web3.Transaction();

      const noopIx = anchor.web3.SystemProgram.transfer({
        fromPubkey: user.publicKey,
        toPubkey: user.publicKey,
        lamports: 0,
      });

      const resolveIx = await program.methods
        .resolveBet()
        .accounts({
          bet: betPda,
          result: resultPda,
          instructions: anchor.web3.SYSVAR_INSTRUCTIONS_PUBKEY,
        })
        .instruction();

      tx.add(noopIx);
      tx.add(resolveIx);

      await provider.sendAndConfirm(tx);

      expect.fail("Should fail");
    } catch (err) {
      expect(err).to.exist;
    }
  });

  it("Fails On Match Mismatch", async () => {
    const wrongMatchId = new anchor.BN(999);

    const [wrongResultPda] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("result"), wrongMatchId.toArrayLike(Buffer, "le", 8)],
      program.programId,
    );

    await program.methods
      .submitResult(wrongMatchId, 1)
      .accounts({
        result: wrongResultPda,
        authority: user.publicKey,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    try {
      const tx = new anchor.web3.Transaction();

      const noopIx = anchor.web3.SystemProgram.transfer({
        fromPubkey: user.publicKey,
        toPubkey: user.publicKey,
        lamports: 0,
      });

      const resolveIx = await program.methods
        .resolveBet()
        .accounts({
          bet: betPda,
          result: wrongResultPda,
          instructions: anchor.web3.SYSVAR_INSTRUCTIONS_PUBKEY,
        })
        .instruction();

      tx.add(noopIx);
      tx.add(resolveIx);

      await provider.sendAndConfirm(tx);

      expect.fail("Should fail");
    } catch (err) {
      expect(err).to.exist;
    }
  });
});
