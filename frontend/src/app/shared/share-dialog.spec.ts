import { describe, expect, it } from 'vitest';
import { SharePermission } from '../api';
import { grantsOf, shareRows } from './share-dialog';

describe('share dialog', () => {
  const users = [{ id: 'b', name: 'Bert' }, { id: 'c', name: 'Carla' }];

  it('lists every user with what they have now', () => {
    expect(shareRows(users, [{ userId: 'c', name: 'Carla', permission: SharePermission.EDIT }])).toEqual([
      { userId: 'b', name: 'Bert', permission: undefined },
      { userId: 'c', name: 'Carla', permission: SharePermission.EDIT },
    ]);
  });

  it('keeps grants of users who are not listed any more', () => {
    expect(shareRows([], [{ userId: 'x', permission: SharePermission.VIEW }])).toEqual([
      { userId: 'x', name: 'x', permission: SharePermission.VIEW },
    ]);
  });

  it('sends only users with a permission', () => {
    expect(grantsOf([
      { userId: 'b', name: 'Bert' },
      { userId: 'c', name: 'Carla', permission: SharePermission.VIEW },
    ])).toEqual([{ userId: 'c', permission: SharePermission.VIEW }]);
  });
});
