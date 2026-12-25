package io.github.patrickpraher.notenbank.web;

import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A single byte range of an HTTP {@code Range} header (RFC 9110 §14.1.2), resolved against the
 * size of the representation. Multiple ranges are not supported: such a header is answered with
 * the whole file, which the RFC allows.
 */
public record ByteRange(long first, long last) {

    private static final Pattern SINGLE = Pattern.compile("bytes=\\s*(\\d*)\\s*-\\s*(\\d*)\\s*");

    /** Thrown when a well-formed range lies completely outside the file: answer 416. */
    public static class Unsatisfiable extends Exception {
        public Unsatisfiable() {
            super(null, null, false, false);
        }
    }

    /**
     * @return the range to send, or empty to send the whole file (no header, a header that is not
     *         understood, or several ranges)
     */
    public static Optional<ByteRange> parse(String header, long size) throws Unsatisfiable {
        if (header == null) {
            return Optional.empty();
        }
        Matcher m = SINGLE.matcher(header);
        if (!m.matches() || (m.group(1).isEmpty() && m.group(2).isEmpty())) {
            return Optional.empty();
        }
        try {
            if (m.group(1).isEmpty()) { // suffix range: the last n bytes
                long n = Long.parseLong(m.group(2));
                if (n == 0 || size == 0) {
                    throw new Unsatisfiable();
                }
                return Optional.of(new ByteRange(Math.max(0, size - n), size - 1));
            }
            long first = Long.parseLong(m.group(1));
            long last = m.group(2).isEmpty() ? size - 1 : Math.min(Long.parseLong(m.group(2)), size - 1);
            if (m.group(2).isEmpty() || Long.parseLong(m.group(2)) >= first) {
                if (first >= size) {
                    throw new Unsatisfiable();
                }
                return Optional.of(new ByteRange(first, last));
            }
            return Optional.empty(); // last < first: invalid, ignore the header
        } catch (NumberFormatException tooLarge) {
            return Optional.empty();
        }
    }

    public long length() {
        return last - first + 1;
    }

    public String contentRange(long size) {
        return "bytes " + first + "-" + last + "/" + size;
    }
}
