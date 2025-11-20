const { 
  getBillingAccountByUserId, 
  getPaymentHistory,
  createPayment 
} = require('../../../libs/database/postgres-client');
const { logger } = require('../../../libs/utils/logger');

// Check account balance
const checkBalance = async (userId, entities) => {
  try {
    const account = await getBillingAccountByUserId(userId);
    
    if (!account) {
      throw new Error('ACCOUNT_NOT_FOUND');
    }
    
    const balance = parseFloat(account.current_balance);
    const nextDue = account.next_due_amount ? parseFloat(account.next_due_amount) : 0;
    const nextDueDate = account.next_due_date;
    
    let reply;
    
    if (balance === 0) {
      reply = "Your account is paid in full. You have no outstanding balance.";
    } else if (balance < 0) {
      reply = `You have a credit of $${Math.abs(balance).toFixed(2)} on your account.`;
    } else {
      reply = `Your current account balance is $${balance.toFixed(2)}.`;
      
      if (nextDue > 0 && nextDueDate) {
        const dueDate = new Date(nextDueDate);
        const dateStr = dueDate.toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric'
        });
        reply += ` Your next payment of $${nextDue.toFixed(2)} is due on ${dateStr}.`;
      }
    }
    
    return {
      reply_text: reply,
      requires_confirmation: false,
      action: null,
      data: {
        balance: balance,
        currency: account.currency,
        next_due_date: nextDueDate,
        next_due_amount: nextDue,
        status: account.status
      }
    };
    
  } catch (error) {
    logger.error('Error checking balance', { user_id: userId, error: error.message });
    throw error;
  }
};

// Get payment history
const getPaymentHistoryHandler = async (userId, entities) => {
  try {
    const account = await getBillingAccountByUserId(userId);
    
    if (!account) {
      throw new Error('ACCOUNT_NOT_FOUND');
    }
    
    // Determine date range
    let startDate = null;
    let endDate = null;
    
    if (entities.month) {
      const year = entities.year || new Date().getFullYear();
      const month = parseInt(entities.month);
      startDate = new Date(year, month - 1, 1);
      endDate = new Date(year, month, 0); // Last day of month
    } else if (entities.year) {
      const year = parseInt(entities.year);
      startDate = new Date(year, 0, 1);
      endDate = new Date(year, 11, 31);
    } else {
      // Default: last 3 months
      endDate = new Date();
      startDate = new Date();
      startDate.setMonth(startDate.getMonth() - 3);
    }
    
    const payments = await getPaymentHistory(
      account.account_id,
      startDate?.toISOString().split('T')[0],
      endDate?.toISOString().split('T')[0]
    );
    
    if (payments.length === 0) {
      const periodStr = entities.month 
        ? `in ${new Date(startDate).toLocaleDateString('en-US', { month: 'long' })}`
        : 'recently';
      
      return {
        reply_text: `You have no payments ${periodStr}.`,
        requires_confirmation: false,
        action: null,
        data: {
          payments: [],
          total: 0,
          currency: account.currency
        }
      };
    }
    
    // Format payment list
    const total = payments.reduce((sum, p) => sum + parseFloat(p.amount), 0);
    
    const paymentList = payments.slice(0, 5).map(payment => {
      const date = new Date(payment.payment_date);
      const dateStr = date.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric'
      });
      return `$${parseFloat(payment.amount).toFixed(2)} on ${dateStr}`;
    }).join(', ');
    
    let reply;
    if (payments.length === 1) {
      reply = `You made one payment: ${paymentList}.`;
    } else if (payments.length <= 5) {
      reply = `You made ${payments.length} payments: ${paymentList}.`;
    } else {
      reply = `You made ${payments.length} payments. The most recent are: ${paymentList}.`;
    }
    
    return {
      reply_text: reply,
      requires_confirmation: false,
      action: null,
      data: {
        payments: payments.map(p => ({
          payment_id: p.payment_id,
          date: p.payment_date,
          amount: parseFloat(p.amount),
          method: p.payment_method,
          status: p.status
        })),
        total: total,
        currency: account.currency
      }
    };
    
  } catch (error) {
    logger.error('Error getting payment history', { user_id: userId, error: error.message });
    throw error;
  }
};

// Prepare payment (confirmation prompt)
const preparePayment = async (userId, entities) => {
  try {
    const account = await getBillingAccountByUserId(userId);
    
    if (!account) {
      throw new Error('ACCOUNT_NOT_FOUND');
    }
    
    if (!entities.amount || parseFloat(entities.amount) <= 0) {
      return {
        reply_text: "Please specify a payment amount greater than zero.",
        requires_confirmation: false,
        action: null
      };
    }
    
    const amount = parseFloat(entities.amount);
    const currentBalance = parseFloat(account.current_balance);
    const newBalance = currentBalance - amount;
    
    let reply = `You want to make a payment of $${amount.toFixed(2)}.`;
    
    if (currentBalance > 0) {
      reply += ` Your current balance is $${currentBalance.toFixed(2)}.`;
    }
    
    if (newBalance < 0) {
      reply += ` This will result in a credit of $${Math.abs(newBalance).toFixed(2)}.`;
    } else if (newBalance === 0) {
      reply += ` This will pay your balance in full.`;
    } else {
      reply += ` Your new balance will be $${newBalance.toFixed(2)}.`;
    }
    
    reply += " Say 'confirm' to proceed or 'cancel' to abort.";
    
    return {
      reply_text: reply,
      requires_confirmation: true,
      action: null,
      data: {
        payment_amount: amount,
        current_balance: currentBalance,
        new_balance: newBalance,
        overpayment: newBalance < 0
      },
      action_payload: {
        account_id: account.account_id,
        account_number: account.account_number,
        amount: amount
      }
    };
    
  } catch (error) {
    logger.error('Error preparing payment', { user_id: userId, error: error.message });
    throw error;
  }
};

// Execute payment
const executePayment = async (userId, paymentData) => {
  try {
    const account = await getBillingAccountByUserId(userId);
    
    if (!account) {
      throw new Error('ACCOUNT_NOT_FOUND');
    }
    
    const amount = parseFloat(paymentData.amount);
    
    // Validate amount
    if (amount <= 0 || amount > 10000) {
      return {
        success: false,
        error_code: 'INVALID_AMOUNT',
        reply_text: "Payment amount must be between $1 and $10,000."
      };
    }
    
    // Create payment record
    const payment = await createPayment(account.account_id, amount, 'default');
    
    // Get updated balance
    const updatedAccount = await getBillingAccountByUserId(userId);
    const newBalance = parseFloat(updatedAccount.current_balance);
    
    logger.info('Payment processed', { 
      user_id: userId, 
      payment_id: payment.payment_id,
      amount: amount
    });
    
    let reply = `Payment of $${amount.toFixed(2)} has been processed.`;
    
    if (newBalance < 0) {
      reply += ` Your new balance is $${Math.abs(newBalance).toFixed(2)} credit.`;
    } else if (newBalance === 0) {
      reply += ` Your account is now paid in full.`;
    } else {
      reply += ` Your new balance is $${newBalance.toFixed(2)}.`;
    }
    
    reply += ` Confirmation number is ${payment.transaction_id}.`;
    
    return {
      success: true,
      reply_text: reply,
      data: {
        transaction_id: payment.transaction_id,
        payment_id: payment.payment_id,
        amount: amount,
        new_balance: newBalance,
        payment_date: payment.payment_date,
        status: payment.status
      }
    };
    
  } catch (error) {
    logger.error('Error executing payment', { user_id: userId, error: error.message });
    return {
      success: false,
      error_code: 'PAYMENT_FAILED',
      reply_text: "Sorry, the payment failed. Please try again or contact support."
    };
  }
};

module.exports = {
  checkBalance,
  getPaymentHistory: getPaymentHistoryHandler,
  preparePayment,
  executePayment
};

