package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.SharingApi;
import io.github.patrickpraher.notenbank.api.model.ShareGrant;
import io.github.patrickpraher.notenbank.api.model.UserRef;
import io.github.patrickpraher.notenbank.service.ShareService;

import java.util.List;
import java.util.UUID;

public class SharingResource implements SharingApi {

    private final ShareService shares;

    public SharingResource(ShareService shares) {
        this.shares = shares;
    }

    @Override
    public List<ShareGrant> getLibraryShares() {
        return shares.library();
    }

    @Override
    public List<ShareGrant> saveLibraryShares(List<ShareGrant> grants) {
        return shares.saveLibrary(grants);
    }

    @Override
    public List<ShareGrant> getPieceShares(UUID pieceId) {
        return shares.piece(pieceId);
    }

    @Override
    public List<ShareGrant> savePieceShares(UUID pieceId, List<ShareGrant> grants) {
        return shares.savePiece(pieceId, grants);
    }

    @Override
    public List<ShareGrant> getSetlistShares(UUID setlistId) {
        return shares.setlist(setlistId);
    }

    @Override
    public List<ShareGrant> saveSetlistShares(UUID setlistId, List<ShareGrant> grants) {
        return shares.saveSetlist(setlistId, grants);
    }

    @Override
    public List<UserRef> listUsers() {
        return shares.users();
    }
}
