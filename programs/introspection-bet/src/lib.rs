use anchor_lang::prelude::*;
use anchor_lang::solana_program::sysvar::instructions::{
    load_current_index_checked, load_instruction_at_checked,
};

declare_id!("6hK1j9bZ8TwbHg4CWznBff25E2mjfQwteuHtpSj316uu");

#[program]
pub mod introspection_bet {
    use super::*;

    pub fn create_bet(ctx: Context<CreateBet>, match_id: u64, prediction: u8) -> Result<()> {
        let bet = &mut ctx.accounts.bet;

        bet.bettor = ctx.accounts.user.key();
        bet.match_id = match_id;
        bet.prediction = prediction;
        bet.resolved = false;

        Ok(())
    }

    pub fn submit_result(ctx: Context<SubmitResult>, match_id: u64, winner: u8) -> Result<()> {
        let result = &mut ctx.accounts.result;

        result.match_id = match_id;
        result.winner = winner;
        result.timestamp = Clock::get()?.unix_timestamp;

        Ok(())
    }

    pub fn resolve_bet(ctx: Context<ResolveBet>) -> Result<()> {
        let current_index =
            load_current_index_checked(&ctx.accounts.instructions.to_account_info())?;

        require!(current_index > 0, ErrorCode::MissingResultInstruction);

        let previous_ix = load_instruction_at_checked(
            (current_index - 1) as usize,
            &ctx.accounts.instructions.to_account_info(),
        )?;

        require!(
            previous_ix.program_id == crate::ID,
            ErrorCode::InvalidPreviousInstruction
        );

        let result = &ctx.accounts.result;
        let bet = &mut ctx.accounts.bet;

        require!(result.match_id == bet.match_id, ErrorCode::MatchMismatch);

        require!(!bet.resolved, ErrorCode::AlreadyResolved);

        bet.resolved = true;

        Ok(())
    }
}

#[account]
#[derive(InitSpace)]
pub struct Bet {
    pub bettor: Pubkey,
    pub match_id: u64,
    pub prediction: u8,
    pub resolved: bool,
}

#[account]
#[derive(InitSpace)]
pub struct MatchResult {
    pub match_id: u64,
    pub winner: u8,
    pub timestamp: i64,
}

#[derive(Accounts)]
#[instruction(match_id: u64)]
pub struct CreateBet<'info> {
    #[account(
        init,
        payer = user,
        space = 8 + Bet::INIT_SPACE,
        seeds = [
            b"bet".as_ref(),
            user.key().as_ref(),
            match_id.to_le_bytes().as_ref()
        ],
        bump
    )]
    pub bet: Account<'info, Bet>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(match_id: u64)]
pub struct SubmitResult<'info> {
    #[account(
        init,
        payer = authority,
        space = 8 + MatchResult::INIT_SPACE,
        seeds = [
            b"result".as_ref(),
            match_id.to_le_bytes().as_ref()
        ],
        bump
    )]
    pub result: Account<'info, MatchResult>,

    #[account(mut)]
    pub authority: Signer<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ResolveBet<'info> {
    #[account(mut)]
    pub bet: Account<'info, Bet>,

    pub result: Account<'info, MatchResult>,

    /// CHECK: instruction sysvar
    #[account(
        address = anchor_lang::solana_program::sysvar::instructions::ID
    )]
    pub instructions: UncheckedAccount<'info>,
}

#[error_code]
pub enum ErrorCode {
    #[msg("Result instruction missing")]
    MissingResultInstruction,

    #[msg("Invalid previous instruction")]
    InvalidPreviousInstruction,

    #[msg("Match mismatch")]
    MatchMismatch,

    #[msg("Already resolved")]
    AlreadyResolved,
}
