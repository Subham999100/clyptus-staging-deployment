import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { Org, OrgContext, OrgGuard, OrgPerms } from '../common/org-context';
import { AiInterviewCampaignsService } from './ai-interview-campaigns.service';
import { AddCampaignLinksDto, CampaignLinkQueryDto, CampaignListQueryDto, CreateAiInterviewCampaignDto } from './dto';

@ApiTags('Org · AI interviews')
@ApiBearerAuth()
@Controller('org/ai-interviews')
@UseGuards(JwtAuthGuard, OrgGuard)
export class AiInterviewCampaignsController {
  constructor(private readonly campaigns: AiInterviewCampaignsService) {}

  @Get('overview')
  @OrgPerms('interviews.read')
  overview(@Org() ctx: OrgContext) {
    return this.campaigns.overview(ctx);
  }

  @Get('campaigns')
  @OrgPerms('interviews.read')
  list(@Org() ctx: OrgContext, @Query() query: CampaignListQueryDto) {
    return this.campaigns.list(ctx, query);
  }

  @Post('campaigns')
  @OrgPerms('interviews.schedule')
  create(@Org() ctx: OrgContext, @Body() dto: CreateAiInterviewCampaignDto) {
    return this.campaigns.create(ctx, dto);
  }

  @Get('campaigns/:campaignId')
  @OrgPerms('interviews.read')
  get(@Org() ctx: OrgContext, @Param('campaignId') campaignId: string) {
    return this.campaigns.get(ctx, campaignId);
  }

  @Post('campaigns/:campaignId/links')
  @OrgPerms('interviews.schedule')
  addLinks(
    @Org() ctx: OrgContext,
    @Param('campaignId') campaignId: string,
    @Body() dto: AddCampaignLinksDto,
  ) {
    return this.campaigns.addLinks(ctx, campaignId, dto);
  }

  @Get('campaigns/:campaignId/links')
  @OrgPerms('interviews.read')
  listLinks(
    @Org() ctx: OrgContext,
    @Param('campaignId') campaignId: string,
    @Query() query: CampaignLinkQueryDto,
  ) {
    return this.campaigns.listLinks(ctx, campaignId, query);
  }

  @Post('campaigns/:campaignId/links/:invitationId/revoke')
  @HttpCode(HttpStatus.OK)
  @OrgPerms('interviews.schedule')
  revokeLink(
    @Org() ctx: OrgContext,
    @Param('campaignId') campaignId: string,
    @Param('invitationId') invitationId: string,
  ) {
    return this.campaigns.revokeLink(ctx, campaignId, invitationId);
  }

  @Post('campaigns/:campaignId/close')
  @HttpCode(HttpStatus.OK)
  @OrgPerms('interviews.schedule')
  close(@Org() ctx: OrgContext, @Param('campaignId') campaignId: string) {
    return this.campaigns.close(ctx, campaignId);
  }

  @Get('campaigns/:campaignId/candidates')
  @OrgPerms('interviews.read')
  candidates(
    @Org() ctx: OrgContext,
    @Param('campaignId') campaignId: string,
    @Query() query: CampaignLinkQueryDto,
  ) {
    return this.campaigns.listCandidates(ctx, campaignId, query);
  }

  @Get('campaigns/:campaignId/candidates/:invitationId/report')
  @OrgPerms('interviews.read')
  candidateReport(
    @Org() ctx: OrgContext,
    @Param('campaignId') campaignId: string,
    @Param('invitationId') invitationId: string,
  ) {
    return this.campaigns.getCandidateReport(ctx, campaignId, invitationId);
  }
}
