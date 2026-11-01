import { ForbiddenException, UnauthorizedException, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { OrganisationStatus, UserRole } from '@prisma/client';
import { resolveOrgContext, OrgGuard, ALLOW_PASSWORD_CHANGE_KEY, ORG_PERMS_KEY } from './org-context';
import { PrismaService } from '../../../database/prisma.service';
import { OrgPermission } from './org-permissions';

describe('resolveOrgContext & OrgGuard', () => {
  let mockPrisma: any;
  let reflector: Reflector;
  let orgGuard: OrgGuard;

  const validOrgUser = {
    userId: 'user_1',
    role: UserRole.RECRUITER,
    organisationId: 'org_1',
    email: 'recruiter@example.com',
    firstName: 'Jane',
    lastName: 'Doe',
    sessionId: 'sess_1',
  };

  const activeProfile = {
    id: 'prof_1',
    userId: 'user_1',
    organisationId: 'org_1',
    status: 'ACTIVE',
    permissions: ['jobs.read.all', 'jobs.create'] as OrgPermission[],
  };

  const activeOrg = {
    id: 'org_1',
    name: 'Acme Corp',
    status: OrganisationStatus.ACTIVE,
  };

  beforeEach(() => {
    mockPrisma = {
      user: {
        findUnique: jest.fn(),
      },
      orgMemberProfile: {
        findUnique: jest.fn(),
      },
      organisation: {
        findUnique: jest.fn(),
      },
    };
    reflector = new Reflector();
    orgGuard = new OrgGuard(reflector, mockPrisma as unknown as PrismaService);
  });

  describe('resolveOrgContext', () => {
    it('throws ForbiddenException if role is not an organisation role', async () => {
      await expect(
        resolveOrgContext(mockPrisma, {
          ...validOrgUser,
          role: UserRole.CANDIDATE,
        }),
      ).rejects.toThrow(new ForbiddenException('This area is for organisation members only'));
      expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException if user or profile is not found', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(resolveOrgContext(mockPrisma, validOrgUser)).rejects.toThrow(
        new ForbiddenException('Your organisation membership is not active'),
      );
    });

    it('throws ForbiddenException if profile status is not ACTIVE', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user_1',
        orgMemberProfile: { ...activeProfile, status: 'SUSPENDED' },
        organisation: activeOrg,
      });

      await expect(resolveOrgContext(mockPrisma, validOrgUser)).rejects.toThrow(
        new ForbiddenException('Your organisation membership is not active'),
      );
    });

    it('throws ForbiddenException if profile organisationId does not match user organisationId', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user_1',
        orgMemberProfile: { ...activeProfile, organisationId: 'other_org' },
        organisation: activeOrg,
      });

      await expect(resolveOrgContext(mockPrisma, validOrgUser)).rejects.toThrow(
        new ForbiddenException('Your organisation membership is not active'),
      );
    });

    it('throws ForbiddenException if user has no organisationId', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user_1',
        orgMemberProfile: activeProfile,
        organisation: activeOrg,
      });

      await expect(
        resolveOrgContext(mockPrisma, { ...validOrgUser, organisationId: undefined }),
      ).rejects.toThrow(new ForbiddenException('Your organisation membership is not active'));
    });

    it('throws ForbiddenException if organisation is null or suspended', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user_1',
        orgMemberProfile: activeProfile,
        organisation: { ...activeOrg, status: OrganisationStatus.SUSPENDED },
      });

      await expect(resolveOrgContext(mockPrisma, validOrgUser)).rejects.toThrow(
        new ForbiddenException('Your organisation is not active. Contact platform support.'),
      );
    });

    it('throws ForbiddenException if organisation is archived', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user_1',
        orgMemberProfile: activeProfile,
        organisation: { ...activeOrg, status: OrganisationStatus.ARCHIVED },
      });

      await expect(resolveOrgContext(mockPrisma, validOrgUser)).rejects.toThrow(
        new ForbiddenException('Your organisation is not active. Contact platform support.'),
      );
    });

    it('reuses reliably populated mustChangePassword without requesting it from DB', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user_1',
        orgMemberProfile: activeProfile,
        organisation: activeOrg,
      });

      const ctx = await resolveOrgContext(mockPrisma, {
        ...validOrgUser,
        mustChangePassword: true,
      });

      expect(ctx.mustChangePassword).toBe(true);
      expect(ctx.organisationId).toBe('org_1');
      expect(ctx.organisationName).toBe('Acme Corp');
      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user_1' },
        select: {
          orgMemberProfile: true,
          organisation: {
            select: { id: true, name: true, status: true },
          },
        },
      });
    });

    it('fetches mustChangePassword from DB if not provided as boolean', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user_1',
        mustChangePassword: true,
        orgMemberProfile: activeProfile,
        organisation: activeOrg,
      });

      const ctx = await resolveOrgContext(mockPrisma, {
        ...validOrgUser,
        mustChangePassword: undefined,
      });

      expect(ctx.mustChangePassword).toBe(true);
      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user_1' },
        select: {
          mustChangePassword: true,
          orgMemberProfile: true,
          organisation: {
            select: { id: true, name: true, status: true },
          },
        },
      });
    });
  });

  describe('OrgGuard', () => {
    function createMockContext(user: any, allowPasswordChange = false, requiredPerms?: OrgPermission[]): ExecutionContext {
      const handler = () => {};
      const classRef = class {};
      jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key: string) => {
        if (key === ALLOW_PASSWORD_CHANGE_KEY) return allowPasswordChange;
        if (key === ORG_PERMS_KEY) return requiredPerms;
        return undefined;
      });

      return {
        switchToHttp: () => ({
          getRequest: () => ({
            user,
            headers: {},
            socket: {},
          }),
        }),
        getHandler: () => handler,
        getClass: () => classRef,
      } as unknown as ExecutionContext;
    }

    it('throws UnauthorizedException if no user is authenticated', async () => {
      const context = createMockContext(null);
      await expect(orgGuard.canActivate(context)).rejects.toThrow(
        new UnauthorizedException('Authentication required'),
      );
    });

    it('blocks access if mustChangePassword is true and route does not allow password change', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user_1',
        orgMemberProfile: activeProfile,
        organisation: activeOrg,
      });

      const context = createMockContext(
        { ...validOrgUser, mustChangePassword: true },
        false, // not allowed
      );

      await expect(orgGuard.canActivate(context)).rejects.toThrow(
        new ForbiddenException('Password change required before accessing organisation workspace'),
      );
    });

    it('allows access if mustChangePassword is true and route has @AllowPasswordChange()', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user_1',
        orgMemberProfile: activeProfile,
        organisation: activeOrg,
      });

      const context = createMockContext(
        { ...validOrgUser, mustChangePassword: true },
        true, // allow password change route
      );

      const result = await orgGuard.canActivate(context);
      expect(result).toBe(true);
    });
  });
});
