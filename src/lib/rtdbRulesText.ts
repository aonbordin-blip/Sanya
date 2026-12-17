export const RTDB_RULES_CONSOLE_URL =
  'https://console.firebase.google.com/project/sanyatrust-e35aa/database/sanyatrust-e35aa-default-rtdb/rules';

export const RTDB_RULES_JSON = `{
  "rules": {
    ".read": false,
    ".write": false,
    "system": {
      "lenderConfig": {
        ".read": "auth != null && auth.token.email_verified == true",
        ".write": "auth != null && auth.token.email_verified == true && ((!data.exists() && newData.child('uid').val() == auth.uid && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')) || (data.exists() && data.child('uid').val() == auth.uid && newData.child('uid').val() == data.child('uid').val() && newData.child('email').val() == data.child('email').val() && newData.child('lockedAt').val() == data.child('lockedAt').val()))"
      }
    },
    "borrowers": {
      ".read": "auth != null && auth.token.email_verified == true && (root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')))",
      ".write": "auth != null && auth.token.email_verified == true && (root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')))",
      "$borrowerUid": {
        ".read": "auth != null && auth.token.email_verified == true && (auth.uid == $borrowerUid || root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')))",
        ".write": "auth != null && auth.token.email_verified == true && ((newData.exists() && (auth.uid == $borrowerUid || root.child('system/lenderConfig/uid').val() == auth.uid) && newData.child('uid').val() == $borrowerUid) || (!newData.exists() && (root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')))))"
      }
    },
    "วันเดือนปี": {
      "$uid": {
        ".read": "auth != null && auth.token.email_verified == true && auth.uid == $uid",
        ".write": "auth != null && auth.token.email_verified == true && auth.uid == $uid"
      }
    },
    "แบบร่าง": {
      "$uid": {
        ".read": "auth != null && auth.token.email_verified == true && auth.uid == $uid",
        ".write": "auth != null && auth.token.email_verified == true && auth.uid == $uid && (root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')))"
      }
    },
    "ข้อมูลบุคคล": {
      "$uid": {
        ".read": "auth != null && auth.token.email_verified == true && (auth.uid == $uid || root.child('system/lenderConfig/uid').val() == auth.uid)",
        ".write": "auth != null && auth.token.email_verified == true && auth.uid == $uid"
      }
    },
    "สัญญาตามผู้ใช้": {
      "$uid": {
        ".read": "auth != null && auth.token.email_verified == true && (auth.uid == $uid || root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')))",
        ".write": "auth != null && auth.token.email_verified == true && !newData.exists() && (auth.uid == $uid || root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')))",
        "$contractId": {
          ".write": "auth != null && auth.token.email_verified == true && (auth.uid == $uid || root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')) || (root.child('สัญญา/' + $contractId + '/info/lenderId').val() == auth.uid && root.child('สัญญา/' + $contractId + '/info/borrowerId').val() == $uid) || (root.child('สัญญา/' + $contractId + '/info/borrowerId').val() == auth.uid && root.child('สัญญา/' + $contractId + '/info/lenderId').val() == $uid))"
        }
      }
    },
    "สัญญา": {
      "$contractId": {
        ".read": "auth != null && auth.token.email_verified == true && (data.child('info/lenderId').val() == auth.uid || data.child('info/borrowerId').val() == auth.uid || root.child('system/lenderConfig/uid').val() == auth.uid)",
        ".write": "auth != null && auth.token.email_verified == true && ((!data.exists() && newData.child('info/lenderId').val() == auth.uid && (root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com'))) && newData.child('info/annualInterestRate').val() >= 0 && newData.child('info/annualInterestRate').val() <= 15 && newData.child('info/principalAmount').val() > 0 && newData.child('info/principalAmount').val() <= 100000000 && newData.child('info/isLocked').val() == false && (newData.child('info/borrowerId').val() == '' || root.child('คำขอกู้/' + newData.child('info/loanRequestId').val() + '/borrowerUid').val() == newData.child('info/borrowerId').val() || root.child('borrowers/' + newData.child('info/borrowerId').val()).exists())) || (!newData.exists() && (!data.exists() || data.child('info/lenderId').val() == auth.uid) && (root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')))))",
        "info": {
          ".write": "auth != null && auth.token.email_verified == true && data.exists() && ((data.child('lenderId').val() == auth.uid && newData.child('lenderId').val() == data.child('lenderId').val() && newData.child('annualInterestRate').val() >= 0 && newData.child('annualInterestRate').val() <= 15 && (data.child('isLocked').val() == false || newData.child('borrowerId').val() == data.child('borrowerId').val())) || (data.child('borrowerId').val() == '' && data.child('activeInviteId').val() != '' && newData.child('borrowerId').val() == auth.uid && newData.child('lenderId').val() == data.child('lenderId').val() && newData.child('principalAmount').val() == data.child('principalAmount').val() && newData.child('annualInterestRate').val() == data.child('annualInterestRate').val() && newData.child('verifiedPaidTotal').val() == data.child('verifiedPaidTotal').val()) || (data.child('borrowerId').val() == auth.uid && data.child('isLocked').val() == false && newData.child('status').val() == 'pending_lender' && newData.child('isLocked').val() == false && newData.child('lenderId').val() == data.child('lenderId').val() && newData.child('borrowerId').val() == data.child('borrowerId').val() && newData.child('principalAmount').val() == data.child('principalAmount').val() && newData.child('annualInterestRate').val() == data.child('annualInterestRate').val() && newData.child('verifiedPaidTotal').val() == data.child('verifiedPaidTotal').val()))"
        },
        "installments": {
          "$instId": {
            ".write": "auth != null && auth.token.email_verified == true && (root.child('สัญญา/' + $contractId + '/info/lenderId').val() == auth.uid || (root.child('สัญญา/' + $contractId + '/info/borrowerId').val() == auth.uid && data.exists() && newData.child('paidAmount').val() == data.child('paidAmount').val() && ((data.child('borrowerId').val() == '' && newData.child('borrowerId').val() == auth.uid) || newData.child('status').val() == 'pending_verification')))"
          }
        },
        "signatures": {
          "borrower": {
            ".write": "auth != null && auth.token.email_verified == true && !data.exists() && root.child('สัญญา/' + $contractId + '/info/borrowerId').val() == auth.uid && newData.child('signerUid').val() == auth.uid && newData.child('signerRole').val() == 'borrower'"
          },
          "lender": {
            ".write": "auth != null && auth.token.email_verified == true && !data.exists() && root.child('สัญญา/' + $contractId + '/info/lenderId').val() == auth.uid && newData.child('signerUid').val() == auth.uid && newData.child('signerRole').val() == 'lender'"
          }
        },
        "payments": {
          "$paymentId": {
            ".write": "auth != null && auth.token.email_verified == true && ((!data.exists() && ((root.child('สัญญา/' + $contractId + '/info/borrowerId').val() == auth.uid && newData.child('status').val() == 'pending_verification') || (root.child('สัญญา/' + $contractId + '/info/lenderId').val() == auth.uid && (newData.child('status').val() == 'pending_verification' || newData.child('status').val() == 'approved'))) && newData.child('submittedByUid').val() == auth.uid && newData.child('amount').val() > 0) || (data.exists() && root.child('สัญญา/' + $contractId + '/info/lenderId').val() == auth.uid && data.child('status').val() == 'pending_verification' && (newData.child('status').val() == 'approved' || newData.child('status').val() == 'rejected') && newData.child('amount').val() == data.child('amount').val()))"
          }
        },
        "amendments": {
          "$amendmentId": {
            ".write": "auth != null && auth.token.email_verified == true && newData.child('newInterestRate').val() >= 0 && newData.child('newInterestRate').val() <= 15 && ((!data.exists() && root.child('สัญญา/' + $contractId + '/info/lenderId').val() == auth.uid) || (data.exists() && (root.child('สัญญา/' + $contractId + '/info/lenderId').val() == auth.uid || root.child('สัญญา/' + $contractId + '/info/borrowerId').val() == auth.uid)))"
          }
        },
        "auditLogs": {
          "$logId": {
            ".write": "auth != null && auth.token.email_verified == true && !data.exists() && newData.child('actorUid').val() == auth.uid && (root.child('สัญญา/' + $contractId + '/info/lenderId').val() == auth.uid || root.child('สัญญา/' + $contractId + '/info/borrowerId').val() == auth.uid || root.child('สัญญา/' + $contractId + '/info/activeInviteId').val() != '')"
          }
        },
        "invites": {
          "$inviteId": {
            ".write": "auth != null && auth.token.email_verified == true && (root.child('สัญญา/' + $contractId + '/info/lenderId').val() == auth.uid || (data.exists() && data.child('status').val() == 'active' && data.child('claimedByUid').val() == '' && newData.child('claimedByUid').val() == auth.uid))"
          }
        },
        "overdueAlerts": {
          "$instId": {
            ".write": "auth != null && auth.token.email_verified == true && !data.exists() && (root.child('สัญญา/' + $contractId + '/info/lenderId').val() == auth.uid || root.child('สัญญา/' + $contractId + '/info/borrowerId').val() == auth.uid)"
          }
        }
      }
    },
    "คำขอกู้": {
      ".indexOn": ["borrowerUid"],
      ".read": "auth != null && auth.token.email_verified == true && (root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')) || (query.orderByChild == 'borrowerUid' && query.equalTo == auth.uid))",
      ".write": "auth != null && auth.token.email_verified == true && !newData.exists() && (root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')))",
      "$requestId": {
        ".read": "auth != null && auth.token.email_verified == true && (data.child('borrowerUid').val() == auth.uid || root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')))",
        ".write": "auth != null && auth.token.email_verified == true && ((!data.exists() && newData.child('borrowerUid').val() == auth.uid && newData.child('status').val() == 'pending_review') || (data.exists() && data.child('borrowerUid').val() == auth.uid && newData.child('borrowerUid').val() == auth.uid && newData.child('status').val() == 'cancelled') || ((root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com'))) && (!newData.exists() || (data.exists() && (newData.child('status').val() == 'approved' || newData.child('status').val() == 'rejected') && newData.child('reviewedByUid').val() == auth.uid))))"
      }
    },
    "การแจ้งเตือน": {
      "$uid": {
        ".read": "auth != null && auth.token.email_verified == true && auth.uid == $uid",
        "$notifId": {
          ".write": "auth != null && auth.token.email_verified == true && (auth.uid == $uid || (!data.exists() && newData.child('recipientUid').val() == $uid))"
        },
        ".write": "auth != null && auth.token.email_verified == true && auth.uid == $uid && !newData.exists()"
      }
    },
    "invites": {
      ".read": "auth != null && auth.token.email_verified == true && root.child('system/lenderConfig/uid').val() == auth.uid",
      "$inviteId": {
        ".read": "auth != null && auth.token.email_verified == true",
        ".write": "auth != null && auth.token.email_verified == true && ((!data.exists() && newData.exists() && newData.child('lenderId').val() == auth.uid && (root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')))) || (data.exists() && newData.exists() && (data.child('lenderId').val() == auth.uid || (data.child('status').val() == 'active' && data.child('claimedByUid').val() == '' && newData.child('claimedByUid').val() == auth.uid))) || (!newData.exists() && (!data.exists() || data.child('lenderId').val() == auth.uid) && (root.child('system/lenderConfig/uid').val() == auth.uid || (!root.child('system/lenderConfig/uid').exists() && (auth.token.email == 'aon.bordin@gmail.com' || auth.token.email == 'Aon.bordin@gmail.com' || auth.token.email == 'thongban1993@gmail.com')))))"
      }
    },
    "pdpaRequests": {
      "$uid": {
        ".read": "auth != null && auth.token.email_verified == true && (auth.uid == $uid || root.child('system/lenderConfig/uid').val() == auth.uid)",
        ".write": "auth != null && auth.token.email_verified == true && (auth.uid == $uid || (!newData.exists() && root.child('system/lenderConfig/uid').val() == auth.uid))"
      }
    }
  }
}`;
