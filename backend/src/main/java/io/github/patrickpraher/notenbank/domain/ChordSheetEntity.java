package io.github.patrickpraher.notenbank.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.MapsId;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;
import java.util.regex.Pattern;

/** The ChordPro source of a chord sheet. Rendering and transposition happen in the browser. */
@Entity
@Table(name = "chord_sheet")
public class ChordSheetEntity extends PanacheEntityBase {

    private static final Pattern TAB_BLOCK = Pattern.compile(
            "(?ims)^\\s*\\{\\s*(?:start_of_tab|sot)\\b[^}]*}.*?(?:^\\s*\\{\\s*(?:end_of_tab|eot)\\s*}|\\z)");
    private static final Pattern DIRECTIVE = Pattern.compile("(?m)^\\s*\\{[^}]*}\\s*$");
    private static final Pattern CHORD = Pattern.compile("\\[[^\\]]*]");
    private static final Pattern COMMENT = Pattern.compile("(?m)^#.*$");

    @Id
    @Column(name = "piece_id")
    public UUID pieceId;

    @MapsId
    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "piece_id")
    public PieceEntity piece;

    @Column(nullable = false, columnDefinition = "text")
    public String source;

    /** Tuning the diagrams are drawn for (#27), a Tuning enum value */
    @Column(nullable = false, length = 16)
    public String tuning = "STANDARD";

    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;

    /** The words of the song for the full-text search: no chords, directives or tablature. */
    public static String lyrics(String chordPro) {
        if (chordPro == null) return "";
        String s = TAB_BLOCK.matcher(chordPro).replaceAll(" ");
        s = DIRECTIVE.matcher(s).replaceAll(" ");
        s = COMMENT.matcher(s).replaceAll(" ");
        s = CHORD.matcher(s).replaceAll("");
        return s.replaceAll("\\s+", " ").strip();
    }
}
