use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedQrisInfo {
    pub merchant_name: String,
    pub merchant_city: String,
    pub point_of_initiation: String,
    pub has_amount: bool,
    pub crc_valid: bool,
}

/// Menghitung CRC16-CCITT (polynomial 0x1021, initial value 0xFFFF, tanpa final XOR).
pub fn compute_crc16_ccitt(data: &[u8]) -> u16 {
    let mut crc: u16 = 0xFFFF;
    for &byte in data {
        crc ^= (byte as u16) << 8;
        for _ in 0..8 {
            if (crc & 0x8000) != 0 {
                crc = (crc << 1) ^ 0x1021;
            } else {
                crc <<= 1;
            }
        }
    }
    crc
}

/// Memparsing string EMVCo TLV (2-char Tag, 2-digit decimal Length, Value).
pub fn parse_tlv(raw: &str) -> Result<Vec<(String, String)>, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Payload QRIS tidak boleh kosong.".to_string());
    }

    let bytes = trimmed.as_bytes();
    let mut idx = 0usize;
    let mut entries = Vec::new();

    while idx < bytes.len() {
        if idx + 4 > bytes.len() {
            return Err(format!(
                "Format TLV EMVCo terpotong pada posisi byte {}.",
                idx
            ));
        }

        let tag = std::str::from_utf8(&bytes[idx..idx + 2])
            .map_err(|_| "Tag TLV bukan UTF-8 valid.".to_string())?;
        let len_str = std::str::from_utf8(&bytes[idx + 2..idx + 4])
            .map_err(|_| "Panjang TLV bukan UTF-8 valid.".to_string())?;

        if !tag.chars().all(|c| c.is_ascii_digit()) {
            return Err(format!("Tag EMVCo tidak valid: '{}'.", tag));
        }

        let len: usize = len_str
            .parse()
            .map_err(|_| format!("Panjang TLV untuk tag '{}' tidak valid: '{}'.", tag, len_str))?;

        let val_start = idx + 4;
        let val_end = val_start + len;
        if val_end > bytes.len() {
            return Err(format!(
                "Nilai TLV untuk tag '{}' melebihi panjang payload (butuh {} byte, sisa {}).",
                tag,
                len,
                bytes.len() - val_start
            ));
        }

        let value = std::str::from_utf8(&bytes[val_start..val_end])
            .map_err(|_| format!("Nilai tag '{}' bukan UTF-8 valid.", tag))?;

        entries.push((tag.to_string(), value.to_string()));
        idx = val_end;
    }

    Ok(entries)
}

/// Memvalidasi format TLV EMVCo QRIS dan mengekstrak nama merchant (Tag 59).
pub fn parse_and_validate_qris(raw_payload: &str) -> Result<ParsedQrisInfo, String> {
    let trimmed = raw_payload.trim();
    let entries = parse_tlv(trimmed)?;

    let pfi = entries
        .iter()
        .find(|(t, _)| t == "00")
        .map(|(_, v)| v.as_str())
        .ok_or_else(|| "Payload bukan QRIS/EMVCo valid (Tag 00 tidak ditemukan).".to_string())?;

    if pfi != "01" {
        return Err(format!(
            "Payload Format Indicator (Tag 00) tidak dikenali: '{}'.",
            pfi
        ));
    }

    let merchant_name = entries
        .iter()
        .find(|(t, _)| t == "59")
        .map(|(_, v)| v.clone())
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| "Nama Merchant (Tag 59) tidak ditemukan pada payload QRIS.".to_string())?;

    let merchant_city = entries
        .iter()
        .find(|(t, _)| t == "60")
        .map(|(_, v)| v.clone())
        .unwrap_or_default();

    let point_of_initiation = entries
        .iter()
        .find(|(t, _)| t == "01")
        .map(|(_, v)| v.clone())
        .unwrap_or_else(|| "11".to_string());

    let has_amount = entries.iter().any(|(t, _)| t == "54");

    // Verifikasi CRC16 pada Tag 63 bila tersedia
    let crc_valid = if let Some((_, expected_crc)) = entries.iter().find(|(t, _)| t == "63") {
        if expected_crc.len() == 4 && trimmed.len() >= 4 {
            let body_with_6304 = &trimmed[..trimmed.len() - 4];
            let computed = format!("{:04X}", compute_crc16_ccitt(body_with_6304.as_bytes()));
            computed.eq_ignore_ascii_case(expected_crc)
        } else {
            false
        }
    } else {
        false
    };

    Ok(ParsedQrisInfo {
        merchant_name,
        merchant_city,
        point_of_initiation,
        has_amount,
        crc_valid,
    })
}

/// Mengubah QRIS Statis menjadi QRIS Dinamis EMVCo dengan menyuntikkan Tag 01=12, Tag 54=nominal, dan CRC16-CCITT (Tag 63).
pub fn generate_dynamic_qris(static_payload: &str, amount: u64) -> Result<String, String> {
    if amount == 0 {
        return Err("Nominal QRIS dinamis harus lebih besar dari 0.".to_string());
    }

    // Validasi struktur dasar dulu
    let _info = parse_and_validate_qris(static_payload)?;
    let entries = parse_tlv(static_payload)?;

    let mut rebuilt: Vec<(String, String)> = Vec::with_capacity(entries.len() + 2);
    let mut has_tag_01 = false;
    let mut inserted_amount = false;
    let amount_str = amount.to_string();

    if amount_str.len() > 13 {
        return Err("Nominal transaksi melebihi batas standar EMVCo (maks 13 digit).".to_string());
    }

    for (tag, value) in entries {
        // Hapus Tag 54 (amount lama) & Tag 63 (CRC lama)
        if tag == "54" || tag == "63" {
            continue;
        }

        if tag == "01" {
            has_tag_01 = true;
            rebuilt.push(("01".to_string(), "12".to_string()));
            continue;
        }

        // Sisipkan Tag 54 tepat sebelum Tag 58 (Country Code) jika belum disisipkan setelah Tag 53
        if !inserted_amount && tag == "58" {
            rebuilt.push(("54".to_string(), amount_str.clone()));
            inserted_amount = true;
        }

        let is_currency_tag = tag == "53";
        rebuilt.push((tag, value));

        // Posisi paling standar EMVCo: tepat setelah Tag 53 (Transaction Currency 360)
        if is_currency_tag && !inserted_amount {
            rebuilt.push(("54".to_string(), amount_str.clone()));
            inserted_amount = true;
        }
    }

    // Jika Tag 01 tidak ada di payload sumber, sisipkan setelah Tag 00
    if !has_tag_01 {
        let insert_pos = rebuilt
            .iter()
            .position(|(t, _)| t == "00")
            .map(|p| p + 1)
            .unwrap_or(0);
        rebuilt.insert(insert_pos, ("01".to_string(), "12".to_string()));
    }

    // Jika Tag 53 & 58 tidak ditemukan, tempelkan Tag 54 sebelum Tag 63
    if !inserted_amount {
        rebuilt.push(("54".to_string(), amount_str));
    }

    let mut payload_body = String::new();
    for (tag, val) in rebuilt {
        let val_len = val.len();
        if val_len > 99 {
            return Err(format!("Panjang nilai tag '{}' melebihi 99 byte.", tag));
        }
        payload_body.push_str(&format!("{}{:02}{}", tag, val_len, val));
    }

    payload_body.push_str("6304");
    let crc = compute_crc16_ccitt(payload_body.as_bytes());
    payload_body.push_str(&format!("{:04X}", crc));

    Ok(payload_body)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn build_sample_static_qris() -> String {
        let tag26_val = "0011ID.CO.BRI.WWW011893600002000001234502150000000123456780303UMI";
        let body = format!(
            "00020101021126{:02}{}5204581253033605802ID5914KOPI NUSANTARA6007JAKARTA6105101106304",
            tag26_val.len(),
            tag26_val
        );
        let crc = compute_crc16_ccitt(body.as_bytes());
        format!("{}{:04X}", body, crc)
    }

    #[test]
    fn test_crc16_ccitt_standard_vector() {
        // Standard CRC-16/CCITT-FALSE check value for "123456789" is 0x29B1
        assert_eq!(compute_crc16_ccitt(b"123456789"), 0x29B1);
    }

    #[test]
    fn test_parse_and_validate_static_qris() {
        let static_qr = build_sample_static_qris();
        let parsed = parse_and_validate_qris(&static_qr).expect("QRIS statis harus valid");
        assert_eq!(parsed.merchant_name, "KOPI NUSANTARA");
        assert_eq!(parsed.merchant_city, "JAKARTA");
        assert_eq!(parsed.point_of_initiation, "11");
        assert!(!parsed.has_amount);
        assert!(parsed.crc_valid);
    }

    #[test]
    fn test_generate_dynamic_qris_injects_tag_01_54_and_valid_crc16() {
        let static_qr = build_sample_static_qris();
        let dynamic_qr =
            generate_dynamic_qris(&static_qr, 55000).expect("generate_dynamic_qris harus sukses");

        // Harus mengubah Tag 01 dari 11 -> 12
        assert!(dynamic_qr.contains("010212"));
        assert!(!dynamic_qr.contains("010211"));

        // Harus menyisipkan Tag 54 dengan panjang 05 dan nilai 55000
        assert!(dynamic_qr.contains("540555000"));

        // Validasi ulang struktur & CRC16-CCITT hasil akhir
        let parsed = parse_and_validate_qris(&dynamic_qr).expect("QRIS dinamis harus valid");
        assert_eq!(parsed.merchant_name, "KOPI NUSANTARA");
        assert_eq!(parsed.point_of_initiation, "12");
        assert!(parsed.has_amount);
        assert!(parsed.crc_valid, "CRC16-CCITT Tag 63 harus valid");

        // Uji mengganti nominal jika sudah ada Tag 54 sebelumnya
        let updated_qr = generate_dynamic_qris(&dynamic_qr, 125500).unwrap();
        assert!(updated_qr.contains("5406125500"));
        assert!(!updated_qr.contains("540555000"));
        assert!(parse_and_validate_qris(&updated_qr).unwrap().crc_valid);
    }
}
